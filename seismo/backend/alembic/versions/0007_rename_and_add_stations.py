"""переименование станций и новые станции

Переименование: AGAL→AGL, BOLG→BLGL, QZLS→KZLS, PSK→PSKM.
Новые станции (данных пока нет): BSHR, KHMS, JZAX, PKMR, SHLK, TKXM, NRST.

Как переименовываем:
  * меняется только stations.code — события, группы (AGMK/NGMK), названия остаются привязаны к станции;
  * старый код попадает в aliases, поэтому файлы/данные со старым кодом (agalik, PSK_...) по-прежнему находят станцию;
  * новый код убирается из aliases (иначе он дублировал бы основной);
  * record_hash событий включает код станции → хеши переименованных станций пересчитываются,
    иначе повторный импорт тех же данных создал бы дубли. Вручную правленные события (updated_at не NULL)
    сохраняют прежний хеш (их значения изменены относительно источника).
  * если станция с новым кодом уже есть (напр. KZLS, добавленная ранее): старая станция сливается в неё —
    записи переносятся, точные копии (одинаковый хеш) отбрасываются, группа/название сохраняются, ничего не теряется.
Миграция идемпотентна.

Revision ID: 0007
Revises: 0006
"""
import hashlib
from decimal import Decimal

from alembic import op
import sqlalchemy as sa

revision = "0007"
down_revision = "0006"
branch_labels = None
depends_on = None

RENAMES = [("AGAL", "AGL"), ("BOLG", "BLGL"), ("QZLS", "KZLS"), ("PSK", "PSKM")]
NEW_STATIONS = ["BSHR", "KHMS", "JZAX", "PKMR", "SHLK", "TKXM", "NRST"]

# должно совпадать с app/services/parsing.py (record_hash)
NUM_FIELDS = ["s_minus_p", "r_km", "amp_p", "amp_s", "mb", "ml", "ep_vp", "ep_vs", "ep_vp_vs"]


def _norm_time(t) -> str:
    return "" if t is None else f"{t.hour:02}:{t.minute:02}:{t.second:02}.{t.microsecond // 100000}"


def _norm_dec(d) -> str:
    if d is None:
        return ""
    d = Decimal(d).normalize()
    return "0" if d == 0 else format(d, "f")


def _hash(code: str, e) -> str:
    parts = [code, e.event_date.isoformat() if e.event_date else "", e.p_phase or "",
             _norm_time(e.p_time), e.s_phase or "", _norm_time(e.s_time), _norm_time(e.origin_time)]
    parts += [_norm_dec(getattr(e, f)) for f in NUM_FIELDS]
    return hashlib.sha256("|".join(parts).encode()).hexdigest()


def _rehash(conn, station_id: int, code: str) -> None:
    rows = conn.execute(sa.text(
        "SELECT id, event_date, p_phase, p_time, s_phase, s_time, origin_time, " + ", ".join(NUM_FIELDS) +
        " FROM seismic_events WHERE station_id = :s AND updated_at IS NULL"), {"s": station_id}).all()
    if rows:
        conn.execute(sa.text("UPDATE seismic_events SET record_hash = :h WHERE id = :i"),
                     [{"h": _hash(code, r), "i": r.id} for r in rows])


def _merge_into_target(conn, src: int, dst: int, old: str, new: str) -> None:
    """Станция с новым кодом уже существует (с данными или без): сливаем старую в неё без потери данных.
    Записи старой станции получают хеш с новым кодом; точные копии (тот же хеш уже есть в целевой) отбрасываются,
    остальные переносятся. Группа и название берутся у целевой, а если там пусто — у старой."""
    _rehash(conn, src, new)
    dup = conn.execute(sa.text("""
        DELETE FROM seismic_events s USING seismic_events d
        WHERE s.station_id = :src AND d.station_id = :dst AND s.record_hash = d.record_hash
    """), {"src": src, "dst": dst}).rowcount
    moved = conn.execute(sa.text("UPDATE seismic_events SET station_id = :dst WHERE station_id = :src"),
                         {"src": src, "dst": dst}).rowcount
    conn.execute(sa.text("UPDATE import_files SET station_id = :dst WHERE station_id = :src"), {"src": src, "dst": dst})
    conn.execute(sa.text("""
        UPDATE stations t SET
            group_id = COALESCE(t.group_id, s.group_id),
            name = COALESCE(t.name, s.name),
            is_active = t.is_active OR s.is_active,
            aliases = (SELECT COALESCE(array_agg(DISTINCT a), '{}')
                       FROM unnest(t.aliases || s.aliases || ARRAY[CAST(:old AS varchar(16))]) AS a
                       WHERE a <> CAST(:new AS varchar(16)))
        FROM stations s WHERE t.id = :dst AND s.id = :src
    """), {"src": src, "dst": dst, "old": old, "new": new})
    conn.execute(sa.text("DELETE FROM stations WHERE id = :src"), {"src": src})
    print(f"  {old} → {new}: слияние со станцией {new}; перенесено записей: {moved}, точных копий отброшено: {dup}")


def rename_station(conn, old: str, new: str) -> None:
    st = conn.execute(sa.text("SELECT id FROM stations WHERE code = :c"), {"c": old}).scalar()
    if st is None:
        return  # нечего переименовывать (уже сделано или станции нет)

    target = conn.execute(sa.text("SELECT id FROM stations WHERE code = :c"), {"c": new}).scalar()
    if target is not None:
        _merge_into_target(conn, st, target, old, new)
        return

    conn.execute(sa.text("""
        UPDATE stations
        SET code = :new,
            aliases = array_append(array_remove(array_remove(aliases, CAST(:new AS varchar(16))),
                                                CAST(:old AS varchar(16))), CAST(:old AS varchar(16)))
        WHERE id = :id
    """), {"old": old, "new": new, "id": st})
    conn.execute(sa.text("UPDATE import_files SET station_code = :new WHERE station_code = :old"), {"old": old, "new": new})
    conn.execute(sa.text("UPDATE import_files SET station_hint = :new WHERE station_hint = :old"), {"old": old, "new": new})
    _rehash(conn, st, new)


def add_stations(conn) -> None:
    conn.execute(sa.text("INSERT INTO stations (code) VALUES (:c) ON CONFLICT (code) DO NOTHING"),
                 [{"c": c} for c in NEW_STATIONS])


def upgrade() -> None:
    conn = op.get_bind()
    for old, new in RENAMES:
        rename_station(conn, old, new)
    add_stations(conn)


def downgrade() -> None:
    conn = op.get_bind()
    for old, new in RENAMES:
        rename_station(conn, new, old)
    # удаляются только станции без записей — данные не теряются
    conn.execute(sa.text("DELETE FROM stations WHERE code = ANY(:codes) AND id NOT IN (SELECT station_id FROM seismic_events)"),
                 {"codes": NEW_STATIONS})
