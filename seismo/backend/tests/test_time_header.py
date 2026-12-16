"""Бюллетени, где колонка с датой подписана «Время» (MUR2, mur3, muruntau3, mura): раньше импорт падал
с «Не найдено ни одного листа с таблицей бюллетеня», и станцию нельзя было задать даже вручную."""
import time as _time
import tracemalloc
from datetime import datetime, time
from decimal import Decimal

import openpyxl
import pytest
from openpyxl.styles import PatternFill

from app.db import SessionLocal
from app.models import SeismicEvent
from app.services.parsing import ParseError, parse_excel

H1_MUR = ["№", "Время", "P волна", None, "S волна", None, "Время очага", "S-P", "R(km)", "А в мк/с", None, "MB", "ML", None, "Counts", None, "Sensitivty"]
H2_MUR = [None, None, "Фаза", "Время ч,м,с,", "Фаза", "Время ч,м,с,", None, None, None, "P", "S", None, None, None, "P", "S", None]


def mur_row(n, day=2, p="09:14:01,3", s="09:14:09,8", o="09:13:49,7", sp=time(0, 0, 8, 500000)):
    return [n, datetime(2026, 1, day), "Pg", p, "Sg", s, o, sp, 68.1, 0.77, 0.93, 2.58, 2.17, None, 2068, 2500, 3.7e-08]


def make(path, sheets):
    wb = openpyxl.Workbook()
    wb.remove(wb.active)
    for title, rows in sheets.items():
        ws = wb.create_sheet(title)
        for r in rows:
            ws.append(r)
    wb.save(path)
    return path


@pytest.fixture()
def mur_file(tmp_path):
    return make(tmp_path / "MUR2.xlsx", {"list": [H1_MUR, H2_MUR, mur_row(1), mur_row(2, p="11:11:42,3", s="11:11:46,3", o="11:11:36,8", sp=time(0, 0, 4)), mur_row(3, day=3)]})


def test_date_column_labelled_vremya(mur_file):
    pf = parse_excel(mur_file)
    rows = [r for r in pf.rows if r.kind == "data"]
    assert len(rows) == 3 and pf.sheets == ["list"]
    r = rows[0]
    assert r.event_date.isoformat() == "2026-01-02" and r.p_phase == "Pg" and r.s_phase == "Sg"
    assert r.p_time == time(9, 14, 1, 300000) and r.s_time == time(9, 14, 9, 800000)
    assert r.origin_time == time(9, 13, 49, 700000)                      # «Время очага» — это время в очаге, а не дата
    assert r.nums["s_minus_p"] == Decimal("8.5") and r.nums["r_km"] == Decimal("68.1")   # «R(km)»
    assert r.nums["amp_p"] == Decimal("0.77") and r.nums["amp_s"] == Decimal("0.93")     # «А в мк/с» (кириллическая А)
    assert r.nums["mb"] == Decimal("2.58") and r.nums["ml"] == Decimal("2.17")
    assert r.flags == []                                                  # корректная строка не помечается
    codes = {i.code for i in pf.issues}
    assert "columns_unmapped" in codes                                    # Counts/Sensitivty не теряются молча
    assert next(i for i in pf.issues if i.code == "columns_unmapped").message.count("Counts") == 2
    assert r.raw[14] == 2068                                              # …а сохранены в исходной строке


def test_station_column_and_dotted_time_header(tmp_path):
    h1 = ["№", "Станция", "Время", "P волна", None, "S волна", None, "Время очага", "S-P", "R", "А в мк/с", None, "MB", "ML"]
    h2 = [None, None, None, "Фаза", "Время ч.м.с.", "Фаза", "Время ч.м.с.", None, None, None, "P", "S", None, None]
    row = [1, "MUR3", datetime(2026, 1, 2), "P", "09:14:01,3", "S", "09:14:09,8", "09:13:49,7", time(0, 0, 8, 500000), 68.1, 0.77, 0.93, 2.58, 2.17]
    pf = parse_excel(make(tmp_path / "muruntau3.xlsx", {"Лист1": [h1, h2, row]}))
    r = next(r for r in pf.rows if r.kind == "data")
    assert r.station_raw == "MUR3" and r.event_date.isoformat() == "2026-01-02" and r.p_time == time(9, 14, 1, 300000)
    assert r.nums["r_km"] == Decimal("68.1") and r.nums["mb"] == Decimal("2.58")


def test_accelerometer_layout_with_text_dates_and_excel_errors(tmp_path):
    """mura.xlsx: даты текстом «21,08,2025», S-P = #VALUE!, колонки PGA/Интенсивность вне схемы БД."""
    h1 = ["№", "Время", "P волна", None, "S волна", None, "Время очага", "S-P", "R", "PGA, см/с2", "Интенсивность", None, "Максималь каунт акселерометр", "Sensitivty"]
    h2 = [None, None, "Фаза", "Время ч,м,с,", "Фаза", "Время ч,м,с,", None, None, None, None, None, None, None, None]
    rows = [[i, f"{20 + i},08,2025", "P", "11:47:17,9", "S", "11:47:18,8", "11:47:16,7", "#VALUE!", 7.6, 0.81, 1.5, None, 3418, 0.0002] for i in (1, 2, 3)]
    pf = parse_excel(make(tmp_path / "mura.xlsx", {"sentabr": [h1, h2, *rows]}))
    data = [r for r in pf.rows if r.kind == "data"]
    assert [r.event_date.isoformat() for r in data] == ["2025-08-21", "2025-08-22", "2025-08-23"]
    assert all(r.nums["s_minus_p"] is None and r.nums["r_km"] == Decimal("7.6") for r in data)
    assert all(not any(f.startswith("excel_error") for f in r.flags) for r in data)   # «мёртвая» колонка — один вывод на лист
    msgs = {i.code: i.message for i in pf.issues}
    assert "PGA, см/с2" in msgs["columns_unmapped"] and "Интенсивность" in msgs["columns_unmapped"]
    assert "columns_empty" in msgs and "date_separator" in msgs


def test_date_column_still_wins_over_vremya(tmp_path):
    """Старый формат («Дата» + P волна/Время) разбирается как раньше: «Время» не подменяет «Дата»."""
    h1 = ["No", "Станция", "Дата", "P волна", None, "S волна", None, "Время в очаге", "S-P", "R км", "A в мк/с", None, "Mb", "ML"]
    h2 = [None, None, None, "Фаза", "Время", "Фаза", "Время", None, None, None, "P", "S", None, None]
    row = [1, "SOKH", datetime(2026, 3, 5), "eP", "01:59:27,0", "eS", "02:00:01,5", "01:59:10,0", 34.5, 280.4, 1.2, 2.3, 3.4, 3.1]
    pf = parse_excel(make(tmp_path / "x.xlsx", {"a": [h1, h2, row]}))
    r = next(r for r in pf.rows if r.kind == "data")
    assert r.station_raw == "SOKH" and r.event_date.isoformat() == "2026-03-05" and r.origin_time == time(1, 59, 10)


def test_no_table_still_gives_clear_error(tmp_path):
    with pytest.raises(ParseError, match="Не найдено ни одного листа"):
        parse_excel(make(tmp_path / "junk.xlsx", {"a": [["foo", "bar"], [1, 2]]}))


def test_sheet_with_million_row_dimension_does_not_exhaust_memory(tmp_path, mur_file):
    """mura.xlsx: размер листа A1:Z1048574 (форматирование) раньше приводил к чтению миллиона пустых строк и падению процесса."""
    wb = openpyxl.load_workbook(mur_file)
    wb["list"].cell(row=1048574, column=26).fill = PatternFill("solid", fgColor="FFFF00")   # пустая ячейка с форматом растягивает размер листа
    big = tmp_path / "big.xlsx"
    wb.save(big)
    assert openpyxl.load_workbook(big).worksheets[0].max_row == 1048574
    tracemalloc.start()
    t0 = _time.time()
    pf = parse_excel(big)
    peak = tracemalloc.get_traced_memory()[1]
    tracemalloc.stop()
    assert len([r for r in pf.rows if r.kind == "data"]) == 3
    assert _time.time() - t0 < 20 and peak < 200 * 1024 * 1024


def test_full_import_flow_station_by_filename_then_manual(admin, mur_file, tmp_path):
    """Сценарий пользователя: файл MUR2.xlsx → импорт в базу; файл без станции в имени → задаём станцию вручную → импорт."""
    admin.post("/api/stations", json={"code": "MUR2"})
    r = admin.post("/api/imports/preview", files=[("files", ("MUR2.xlsx", mur_file.read_bytes(), "x"))]).json()
    f = r["files"][0]
    assert f["station_code"] == "MUR2" and f["rows_total"] == 3 and f["rows_error"] == 0 and f["status"] == "preview"
    done = admin.post(f"/api/imports/{r['id']}/commit").json()
    assert done["rows_imported"] == 3
    with SessionLocal() as db:
        ev = db.query(SeismicEvent).join(SeismicEvent.station).filter_by().all()
        assert len(ev) == 3 and {e.station.code for e in ev} == {"MUR2"}
        first = min(ev, key=lambda e: (e.event_date, e.p_time))
        assert first.origin_time == time(9, 13, 49, 700000) and first.mb == Decimal("2.58")

    # повторная загрузка — только дубликаты
    r2 = admin.post("/api/imports/preview", files=[("files", ("MUR2.xlsx", mur_file.read_bytes(), "x"))]).json()
    assert r2["files"][0]["rows_duplicate"] == 3 and r2["files"][0]["rows_imported"] == 0
    admin.post(f"/api/imports/{r2['id']}/cancel")

    # имя файла без станции: данные читаются, станция задаётся вручную
    r3 = admin.post("/api/imports/preview", files=[("files", ("бюллетень_ноябрь.xlsx", mur_file.read_bytes(), "x"))]).json()
    f3 = r3["files"][0]
    assert f3["station_code"] is None and f3["status"] != "failed" or f3["station_code"] is None
    r4 = admin.patch(f"/api/imports/{r3['id']}/files/{f3['id']}", json={"station_code": "MUR2"}).json()
    assert r4["files"][0]["station_code"] == "MUR2" and r4["files"][0]["rows_total"] == 3   # раньше: «нет ни одного листа»
    assert r4["files"][0]["rows_duplicate"] == 3                                            # те же записи — уже в базе
