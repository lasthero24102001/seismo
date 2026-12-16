"""Миграция 0007: переименование станций (AGAL→AGL, BOLG→BLGL, QZLS→KZLS, PSK→PSKM) и новые станции."""
import importlib.util

import pytest
from sqlalchemy import text

from app.db import engine
from app.services.parsing import NUM_FIELDS, parse_excel, record_hash

from .conftest import ROOT, SAMPLES

spec = importlib.util.spec_from_file_location("m0007", ROOT / "alembic/versions/0007_rename_and_add_stations.py")
m7 = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m7)


def first_row():
    return next(r for r in parse_excel(SAMPLES / "SOKH_22_10_2026.xlsx").rows if r.kind == "data")


def add_event(c, sid, code, r, **extra):
    cols = {"station_id": sid, "event_date": r.event_date, "p_phase": r.p_phase, "p_time": r.p_time,
            "s_phase": r.s_phase, "s_time": r.s_time, "origin_time": r.origin_time,
            "record_hash": record_hash(code, r), **{f: r.nums.get(f) for f in NUM_FIELDS}, **extra}
    c.execute(text(f"INSERT INTO seismic_events ({', '.join(cols)}) VALUES ({', '.join(':' + k for k in cols)})"), cols)


def test_lists_match_request():
    assert m7.RENAMES == [("AGAL", "AGL"), ("BOLG", "BLGL"), ("QZLS", "KZLS"), ("PSK", "PSKM")]
    assert m7.NEW_STATIONS == ["BSHR", "KHMS", "JZAX", "PKMR", "SHLK", "TKXM", "NRST"]


def test_rename_keeps_data_group_and_adds_alias(clean):
    r = first_row()
    with engine.begin() as c:
        gid = c.execute(text("INSERT INTO station_groups (code) VALUES ('GRPT') RETURNING id")).scalar()
        sid = c.execute(text("INSERT INTO stations (code, name, group_id, aliases) VALUES ('OLDX', 'Имя', :g, '{NEWX}') RETURNING id"),
                        {"g": gid}).scalar()
        add_event(c, sid, "OLDX", r)
        m7.rename_station(c, "OLDX", "NEWX")
        m7.rename_station(c, "OLDX", "NEWX")                                   # повтор — ничего не меняет
        st = c.execute(text("SELECT code, name, group_id, aliases FROM stations WHERE id = :i"), {"i": sid}).one()
        h = c.execute(text("SELECT record_hash FROM seismic_events WHERE station_id = :i"), {"i": sid}).scalar()
        c.execute(text("DELETE FROM seismic_events WHERE station_id = :i"), {"i": sid})
        c.execute(text("DELETE FROM stations WHERE id = :i"), {"i": sid})
        c.execute(text("DELETE FROM station_groups WHERE id = :i"), {"i": gid})
    assert st.code == "NEWX" and st.name == "Имя" and st.group_id == gid          # данные и группа на месте
    assert st.aliases == ["OLDX"]                                                  # старый код — алиас, новый из алиасов убран
    assert h == record_hash("NEWX", r)                                             # повторный импорт не даст дублей


def test_edited_event_keeps_hash(clean):
    r = first_row()
    with engine.begin() as c:
        sid = c.execute(text("INSERT INTO stations (code) VALUES ('OLDY') RETURNING id")).scalar()
        add_event(c, sid, "OLDY", r)
        c.execute(text("UPDATE seismic_events SET updated_at = now() WHERE station_id = :i"), {"i": sid})
        m7.rename_station(c, "OLDY", "NEWY")
        h = c.execute(text("SELECT record_hash FROM seismic_events WHERE station_id = :i"), {"i": sid}).scalar()
        c.execute(text("DELETE FROM seismic_events WHERE station_id = :i"), {"i": sid})
        c.execute(text("DELETE FROM stations WHERE id = :i"), {"i": sid})
    assert h == record_hash("OLDY", r)                                             # правленные вручную не трогаем


def test_existing_target_is_merged_without_data_loss(clean):
    """Как у заказчика: и QZLS, и KZLS уже есть, на KZLS — данные. Слияние: ничего не теряется, копии не дублируются."""
    rows = [r for r in parse_excel(SAMPLES / "SOKH_22_10_2026.xlsx").rows if r.kind == "data"][:6]
    with engine.begin() as c:
        gid = c.execute(text("INSERT INTO station_groups (code) VALUES ('GRPM') RETURNING id")).scalar()
        old = c.execute(text("INSERT INTO stations (code, name, group_id) VALUES ('OLDM', 'Имя', :g) RETURNING id"), {"g": gid}).scalar()
        new = c.execute(text("INSERT INTO stations (code) VALUES ('NEWM') RETURNING id")).scalar()
        for r in rows[:4]:
            add_event(c, new, "NEWM", r)           # данные уже на новой станции
        for r in rows[2:]:
            add_event(c, old, "OLDM", r)           # 2 копии + 2 новые записи на старой
        m7.rename_station(c, "OLDM", "NEWM")
        st = c.execute(text("SELECT code, name, group_id, aliases FROM stations WHERE code IN ('OLDM','NEWM')")).all()
        hashes = {h for (h,) in c.execute(text("SELECT record_hash FROM seismic_events WHERE station_id = :i"), {"i": new})}
        n = c.execute(text("SELECT count(*) FROM seismic_events WHERE station_id = :i"), {"i": new}).scalar()
        c.execute(text("DELETE FROM seismic_events WHERE station_id = :i"), {"i": new})
        c.execute(text("DELETE FROM stations WHERE code = 'NEWM'"))
        c.execute(text("DELETE FROM station_groups WHERE id = :i"), {"i": gid})
    assert len(st) == 1 and st[0].code == "NEWM"                                   # старая исчезла, осталась одна
    assert st[0].name == "Имя" and st[0].group_id == gid and st[0].aliases == ["OLDM"]
    assert n == 6 and hashes == {record_hash("NEWM", r) for r in rows}             # 4 + 2 новые, копии не задвоились


def test_add_new_stations_idempotent_no_group(clean):
    with engine.begin() as c:
        m7.add_stations(c)
        m7.add_stations(c)
        rows = c.execute(text("SELECT code, name, group_id, aliases, is_active FROM stations WHERE code = ANY(:w)"),
                         {"w": m7.NEW_STATIONS}).all()
    assert sorted(r.code for r in rows) == sorted(m7.NEW_STATIONS)
    assert all(r.name is None and r.group_id is None and r.aliases == [] and r.is_active for r in rows)
