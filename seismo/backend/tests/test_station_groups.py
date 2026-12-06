"""Группы станций AGMK / NGMK: состав, фильтрация («чужих» станций не видно), назначение, права."""
import importlib.util

from sqlalchemy import text

from app.db import engine

from .conftest import ROOT, login

AGMK = {"TRKL", "BOLG", "SNGR", "YANG", "TOHA"}
NGMK = {"TMD", "MUR1", "MUR2", "MUR3", "MUR4", "MURA", "ZAR1", "ZAR2", "ZAR3"}


def migration():
    spec = importlib.util.spec_from_file_location("m0006", ROOT / "alembic/versions/0006_station_groups.py")
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


def codes(rows):
    return {r["code"] for r in rows}


# ── миграция
def test_migration_seeds_exact_membership_idempotently(clean):
    m = migration()
    assert set(m.MEMBERS["AGMK"]) == AGMK and set(m.MEMBERS["NGMK"]) == NGMK    # ровно списки заказчика
    with engine.begin() as c:
        c.execute(text("UPDATE stations SET group_id = NULL"))
        c.execute(text("DELETE FROM stations WHERE code = ANY(:w)"), {"w": sorted(AGMK | NGMK)})
        m.seed(c); m.seed(c)                                                    # повторный запуск ничего не ломает
        rows = c.execute(text("SELECT s.code, g.code FROM stations s JOIN station_groups g ON g.id = s.group_id")).all()
        n_groups = c.execute(text("SELECT count(*) FROM station_groups")).scalar()
        total = c.execute(text("SELECT count(*) FROM stations WHERE code = ANY(:w)"), {"w": sorted(AGMK | NGMK)}).scalar()
        bays = c.execute(text("SELECT group_id FROM stations WHERE code='BAYS'")).scalar()
    got = {}
    for code, g in rows:
        got.setdefault(g, set()).add(code)
    assert got == {"AGMK": AGMK, "NGMK": NGMK}
    assert n_groups == 2 and total == len(AGMK | NGMK) and bays is None        # другие станции вне групп


def test_migration_keeps_existing_station_data(clean):
    m = migration()
    with engine.begin() as c:
        c.execute(text("INSERT INTO stations (code, name) VALUES ('BOLG', 'Тест') ON CONFLICT (code) DO UPDATE SET name='Тест'"))
        m.seed(c)
        assert c.execute(text("SELECT name FROM stations WHERE code='BOLG'")).scalar() == "Тест"   # название не затронуто


# ── API
def seeded(client):
    """Состав групп как после миграции (clean убирает станции — создаём заново через API)."""
    client.post("/api/stations/bulk", json={"codes": " ".join(sorted(AGMK)), "group_code": "AGMK"})
    client.post("/api/stations/bulk", json={"codes": " ".join(sorted(NGMK)), "group_code": "NGMK"})


def test_groups_endpoint_counts_and_order(admin):
    seeded(admin)
    r = admin.get("/api/stations/groups").json()
    assert [g["code"] for g in r["groups"]] == ["AGMK", "NGMK"]                  # порядок: AGMK, NGMK
    assert [g["stations_count"] for g in r["groups"]] == [5, 9]
    assert r["total"]["stations_count"] == 8 + 5 + 9                             # «Все станции» = все 22


def test_each_group_sees_only_its_own_stations(admin):
    seeded(admin)
    a = admin.get("/api/stations", params={"group": "AGMK"}).json()
    n = admin.get("/api/stations", params={"group": "ngmk"}).json()
    assert codes(a) == AGMK and codes(n) == NGMK
    assert not codes(a) & codes(n)                                               # чужих станций нет
    assert all(x["group_code"] == "AGMK" for x in a) and all(x["group_code"] == "NGMK" for x in n)
    allst = admin.get("/api/stations").json()
    assert AGMK | NGMK | {"BAYS", "ZAMN"} <= codes(allst) and len(allst) == 22  # «Все станции» — абсолютно все
    assert admin.get("/api/stations", params={"group": "NOPE"}).status_code == 404


def test_group_events_count_and_assignment(loaded):
    c, _ = loaded
    c.post("/api/stations", json={"code": "TRKL", "group_code": "AGMK"})
    st = {s["code"]: s for s in c.get("/api/stations").json()}
    c.patch(f"/api/stations/{st['SOKH']['id']}", json={"group_code": "NGMK"})   # назначить существующую станцию с данными
    g = {x["code"]: x for x in c.get("/api/stations/groups").json()["groups"]}
    assert g["NGMK"]["stations_count"] == 1 and g["NGMK"]["events_count"] == 189   # SOKH: 189 записей
    r = c.patch(f"/api/stations/{st['SOKH']['id']}", json={"group_code": None}).json()   # убрать из группы
    assert r["group_code"] is None
    assert c.get("/api/stations", params={"group": "NGMK"}).json() == []
    assert c.patch(f"/api/stations/{st['SOKH']['id']}", json={"group_code": "NOPE"}).status_code == 422
    # название не затирается, если группу меняют отдельно
    c.patch(f"/api/stations/{st['SOKH']['id']}", json={"name": "Сох"})
    c.patch(f"/api/stations/{st['SOKH']['id']}", json={"group_code": "AGMK"})
    s2 = next(x for x in c.get("/api/stations").json() if x["code"] == "SOKH")
    assert s2["name"] == "Сох" and s2["group_code"] == "AGMK"


def test_create_and_bulk_with_group_and_validation(admin):
    r = admin.post("/api/stations", json={"code": "qq1", "group_code": "ngmk"}).json()
    assert r["code"] == "QQ1" and r["group_code"] == "NGMK"
    assert admin.post("/api/stations", json={"code": "QQ2", "group_code": "NOPE"}).status_code == 422
    b = admin.post("/api/stations/bulk", json={"codes": "QQ3 QQ4 QQ1", "group_code": "AGMK"}).json()
    assert b["created"] == ["QQ3", "QQ4"] and [x["code"] for x in b["skipped"]] == ["QQ1"]
    assert admin.post("/api/stations/bulk", json={"codes": "QQ5", "group_code": "NOPE"}).status_code == 422


def test_group_assignment_needs_write_role(admin):
    seeded(admin)
    sid = next(s["id"] for s in admin.get("/api/stations").json() if s["code"] == "BAYS")
    admin.post("/api/users", json={"username": "viewer5", "password": "Viewer1234", "role": "viewer"})
    admin.post("/api/auth/logout"); login(admin, "viewer5", "Viewer1234")
    assert admin.patch(f"/api/stations/{sid}", json={"group_code": "AGMK"}).status_code == 403
    assert len(admin.get("/api/stations", params={"group": "AGMK"}).json()) == 5      # читать группы можно
    assert admin.get("/api/stations/groups").status_code == 200


def test_deleting_station_leaves_group_intact(admin):
    seeded(admin)
    sid = next(s["id"] for s in admin.get("/api/stations").json() if s["code"] == "TOHA")
    assert admin.delete(f"/api/stations/{sid}").status_code == 204
    assert codes(admin.get("/api/stations", params={"group": "AGMK"}).json()) == AGMK - {"TOHA"}
