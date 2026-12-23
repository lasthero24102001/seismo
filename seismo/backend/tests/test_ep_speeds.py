"""Расчётные скорости: Ep Vp = R/(P−очаг), Ep Vs = R/(S−очаг), Ep Vp/Vs = Ep Vp/Ep Vs."""
import io
from datetime import date, time
from decimal import Decimal as D

import openpyxl
import pytest

from app.db import SessionLocal
from app.models import SeismicEvent


@pytest.fixture()
def add(admin):
    sid = admin.post("/api/stations", json={"code": "SKHM"}).json()["id"]

    def _add(n, **kw):
        with SessionLocal() as db:
            e = SeismicEvent(station_id=sid, event_date=date(2026, 3, 23), record_hash=f"h{n}", **kw)
            db.add(e)
            db.commit()
            return e.id
    return _add


ROW = dict(p_time=time(23, 43, 59, 300000), s_time=time(23, 44, 13, 400000), origin_time=time(23, 43, 40), r_km=D("104.9"))


def speeds(admin, i):
    d = admin.get(f"/api/events/{i}").json()
    return [None if d[k] is None else D(str(d[k])) for k in ("ep_vp", "ep_vs", "ep_vp_vs")]


def test_formulas_from_customer(admin, add):
    i = add(1, **ROW)
    assert speeds(admin, i) == [D("5.4352"), D("3.1407"), D("1.7306")]   # 104.9/19.3, 104.9/33.4, 33.4/19.3
    with SessionLocal() as db:
        e = db.get(SeismicEvent, i)
        assert e.ep_vp is None and e.ep_vs is None and e.ep_vp_vs is None   # в таблице ничего не записано


def test_midnight_missing_and_bad_data(admin, add):
    night = add(2, origin_time=time(23, 59, 50), p_time=time(0, 0, 10), s_time=time(0, 0, 30), r_km=D("100"))
    assert speeds(admin, night) == [D("5.0000"), D("2.5000"), D("2.0000")]
    assert speeds(admin, add(3, **{**ROW, "r_km": None})) == [None, None, None]
    assert speeds(admin, add(4, **{**ROW, "origin_time": None})) == [None, None, None]
    no_s = speeds(admin, add(5, **{**ROW, "s_time": None}))
    assert no_s == [D("5.4352"), None, None]
    assert speeds(admin, add(6, **{**ROW, "p_time": time(23, 43, 40)})) [0] is None      # деление на ноль
    assert speeds(admin, add(7, **{**ROW, "p_time": time(23, 43, 30)})) [0] is None      # P раньше очага


def test_bulletin_value_wins_and_edit_recalculates(admin, add):
    own = add(8, ep_vp=D("6.1"), **ROW)
    vp, vs, ratio = speeds(admin, own)
    assert vp == D("6.1") and vs == D("3.1407") and ratio == D("1.9422")   # 6.1 / (104.9/33.4)

    i = add(9, **ROW)
    r = admin.patch(f"/api/events/{i}", json={"r_km": "193"})
    assert r.status_code == 200 and D(str(r.json()["ep_vp"])) == D("10")    # 193/19.3 — пересчитано сразу
    r = admin.patch(f"/api/events/{i}", json={"origin_time": "23:43:39.3"})
    assert D(str(r.json()["ep_vp"])) == D("9.65")                           # 193/20.0


def test_table_sort_report_and_excel(admin, add):
    add(10, **ROW)
    add(11, **{**ROW, "r_km": D("193")})
    items = admin.get("/api/events?sort=ep_vp&order=desc").json()["items"]
    assert [D(str(x["ep_vp"])) for x in items] == [D("10"), D("5.4352")]
    x = admin.get("/api/events/export.xlsx?stations=SKHM")
    ws = openpyxl.load_workbook(io.BytesIO(x.content)).worksheets[0]
    values = {c.value for row in ws.iter_rows() for c in row}
    assert {5.4352, 3.1407, 1.7306} <= values
