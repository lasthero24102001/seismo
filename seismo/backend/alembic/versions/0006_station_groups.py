"""группы станций AGMK и NGMK

Создаёт таблицу групп, колонку stations.group_id и заполняет:
  AGMK: TRKL, BOLG, SNGR, YANG, TOHA
  NGMK: TMD, MUR1, MUR2, MUR3, MUR4, MURA, ZAR1, ZAR2, ZAR3
Недостающие станции создаются (без названий). Существующие станции, их данные и названия не затрагиваются.
Миграция идемпотентна (seed можно вызывать повторно).

Revision ID: 0006
Revises: 0005
"""
from alembic import op
import sqlalchemy as sa

revision = "0006"
down_revision = "0005"
branch_labels = None
depends_on = None

GROUPS = [("AGMK", 1), ("NGMK", 2)]
MEMBERS = {
    "AGMK": ["TRKL", "BOLG", "SNGR", "YANG", "TOHA"],
    "NGMK": ["TMD", "MUR1", "MUR2", "MUR3", "MUR4", "MURA", "ZAR1", "ZAR2", "ZAR3"],
}


def seed(conn) -> None:
    for code, order in GROUPS:
        conn.execute(sa.text("INSERT INTO station_groups (code, sort_order) VALUES (:c, :o) ON CONFLICT (code) DO NOTHING"),
                     {"c": code, "o": order})
    for group, codes in MEMBERS.items():
        conn.execute(sa.text("INSERT INTO stations (code) VALUES (:c) ON CONFLICT (code) DO NOTHING"),
                     [{"c": c} for c in codes])
        conn.execute(sa.text("UPDATE stations SET group_id = (SELECT id FROM station_groups WHERE code = :g) "
                             "WHERE code = ANY(:codes)"), {"g": group, "codes": codes})


def upgrade() -> None:
    op.create_table(
        "station_groups",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("code", sa.String(length=16), nullable=False, unique=True),
        sa.Column("name", sa.String(length=128), nullable=True),
        sa.Column("sort_order", sa.Integer(), server_default=sa.text("0"), nullable=False),
    )
    op.add_column("stations", sa.Column("group_id", sa.Integer(), nullable=True))
    op.create_foreign_key("fk_stations_group", "stations", "station_groups", ["group_id"], ["id"], ondelete="SET NULL")
    op.create_index("ix_stations_group_id", "stations", ["group_id"])
    seed(op.get_bind())


def downgrade() -> None:
    # станции, созданные в upgrade, остаются (данные не теряются); удаляются только группы и связь
    op.drop_index("ix_stations_group_id", table_name="stations")
    op.drop_constraint("fk_stations_group", "stations", type_="foreignkey")
    op.drop_column("stations", "group_id")
    op.drop_table("station_groups")
