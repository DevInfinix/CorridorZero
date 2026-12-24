"""Initial PostGIS schema for CorridorZero."""

from collections.abc import Sequence

import geoalchemy2
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "20261224_0001"
down_revision: str | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

data_provenance_enum = postgresql.ENUM(
    "VERIFIED_PUBLIC",
    "PARTNER_LIVE",
    "SIMULATION",
    name="data_provenance_enum",
    create_type=False,
)
operational_state_enum = postgresql.ENUM(
    "unknown_requires_live_feed",
    "static_baseline_requires_live_feed",
    "live_feed",
    "simulation",
    name="operational_state_enum",
    create_type=False,
)
hospital_ownership_enum = postgresql.ENUM(
    "public",
    "private",
    "trust",
    name="hospital_ownership_enum",
    create_type=False,
)
hospital_tier_enum = postgresql.ENUM(
    "secondary",
    "tertiary",
    "quaternary",
    name="hospital_tier_enum",
    create_type=False,
)
hazard_type_enum = postgresql.ENUM(
    "waterlogging",
    "coastal_surge",
    "underpass_closure",
    name="hazard_type_enum",
    create_type=False,
)
flood_severity_enum = postgresql.ENUM(
    "moderate",
    "high",
    "critical",
    "closed",
    name="flood_severity_enum",
    create_type=False,
)
corridor_road_class_enum = postgresql.ENUM(
    "arterial_highway",
    "bridge_expressway",
    "coastal_expressway",
    name="corridor_road_class_enum",
    create_type=False,
)
bed_class_enum = postgresql.ENUM(
    "ICU_GENERAL",
    "ICU_CARDIAC",
    "ICU_NEURO",
    "ICU_PEDIATRIC",
    "ICU_TRAUMA",
    "BURNS_UNIT",
    name="bed_class_enum",
    create_type=False,
)
bed_lock_state_enum = postgresql.ENUM(
    "AVAILABLE",
    "SOFT_LOCKED",
    "CONFIRMED",
    "RELEASED",
    "EXPIRED",
    name="bed_lock_state_enum",
    create_type=False,
)
actor_role_enum = postgresql.ENUM(
    "PARAMEDIC",
    "DISPATCHER",
    "REFERRING_DOCTOR",
    "ER_DOCTOR",
    "SYSTEM",
    name="actor_role_enum",
    create_type=False,
)
acuity_level_enum = postgresql.ENUM(
    "ESI_1",
    "ESI_2",
    "ESI_3",
    "ESI_4",
    name="acuity_level_enum",
    create_type=False,
)
age_band_enum = postgresql.ENUM(
    "NEONATE",
    "PEDIATRIC",
    "ADULT",
    "GERIATRIC",
    "UNKNOWN",
    name="age_band_enum",
    create_type=False,
)
transfer_status_enum = postgresql.ENUM(
    "TRIAGED",
    "SOFT_LOCKED",
    "EN_ROUTE",
    "CONFIRMED",
    "HANDOVER_COMPLETE",
    "CANCELLED",
    "EXPIRED",
    name="transfer_status_enum",
    create_type=False,
)
bay_prep_status_enum = postgresql.ENUM(
    "PENDING",
    "PREPARING",
    "READY",
    name="bay_prep_status_enum",
    create_type=False,
)
confidence_tier_enum = postgresql.ENUM(
    "LIVE",
    "CACHED",
    "FALLBACK",
    "DEGRADED",
    name="confidence_tier_enum",
    create_type=False,
)

ALL_ENUMS = (
    data_provenance_enum,
    operational_state_enum,
    hospital_ownership_enum,
    hospital_tier_enum,
    hazard_type_enum,
    flood_severity_enum,
    corridor_road_class_enum,
    bed_class_enum,
    bed_lock_state_enum,
    actor_role_enum,
    acuity_level_enum,
    age_band_enum,
    transfer_status_enum,
    bay_prep_status_enum,
    confidence_tier_enum,
)


def upgrade() -> None:
    op.execute("CREATE EXTENSION IF NOT EXISTS postgis")

    bind = op.get_bind()
    for enum_type in ALL_ENUMS:
        enum_type.create(bind, checkfirst=True)

    op.create_table(
        "city_packs",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("slug", sa.String(length=64), nullable=False),
        sa.Column("name", sa.String(length=160), nullable=False),
        sa.Column("country", sa.String(length=2), nullable=False),
        sa.Column("timezone", sa.String(length=64), nullable=False),
        sa.Column("schema_version", sa.String(length=16), nullable=False),
        sa.Column(
            "bbox",
            geoalchemy2.types.Geometry(
                geometry_type="POLYGON",
                srid=4326,
                from_text="ST_GeomFromEWKT",
                name="geometry",
                spatial_index=False,
            ),
            nullable=False,
        ),
        sa.Column("bbox_coords", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("data_provenance", data_provenance_enum, nullable=False),
        sa.Column("operational_status", operational_state_enum, nullable=False),
        sa.Column("verified_at", sa.Date(), nullable=False),
        sa.Column("disclaimer", sa.Text(), nullable=False),
        sa.Column("emergency_numbers", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint("char_length(country) = 2", name=op.f("ck_city_packs_country_iso2")),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_city_packs")),
    )
    op.create_index(op.f("ix_city_packs_slug"), "city_packs", ["slug"], unique=True)
    op.create_index(
        "idx_city_packs_bbox",
        "city_packs",
        ["bbox"],
        unique=False,
        postgresql_using="gist",
    )

    op.create_table(
        "hospitals",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("city_pack_id", sa.String(length=64), nullable=False),
        sa.Column("name", sa.String(length=255), nullable=False),
        sa.Column("short_name", sa.String(length=120), nullable=False),
        sa.Column("ownership", hospital_ownership_enum, nullable=False),
        sa.Column("tier", hospital_tier_enum, nullable=False),
        sa.Column("ward_or_zone", sa.String(length=120), nullable=False),
        sa.Column("corridor_region", sa.String(length=64), nullable=False),
        sa.Column("address", sa.Text(), nullable=False),
        sa.Column("postal_code", sa.String(length=6), nullable=True),
        sa.Column(
            "location",
            geoalchemy2.types.Geometry(
                geometry_type="POINT",
                srid=4326,
                from_text="ST_GeomFromEWKT",
                name="geometry",
                spatial_index=False,
            ),
            nullable=False,
        ),
        sa.Column("phone_boardline", sa.String(length=32), nullable=True),
        sa.Column("phone_emergency", sa.String(length=32), nullable=True),
        sa.Column("phone_note", sa.Text(), nullable=True),
        sa.Column("website", sa.String(length=255), nullable=True),
        sa.Column("image_url", sa.String(length=255), nullable=True),
        sa.Column("has_emergency_dept", sa.Boolean(), nullable=True),
        sa.Column("specialties", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("excluded_services", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("published_bed_capacity", sa.Integer(), nullable=True),
        sa.Column("published_bed_capacity_note", sa.Text(), nullable=True),
        sa.Column("operational_state", operational_state_enum, nullable=False),
        sa.Column("data_provenance", data_provenance_enum, nullable=False),
        sa.Column("sources", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "published_bed_capacity IS NULL OR published_bed_capacity > 0",
            name=op.f("ck_hospitals_published_bed_capacity_positive"),
        ),
        sa.ForeignKeyConstraint(
            ["city_pack_id"],
            ["city_packs.id"],
            name=op.f("fk_hospitals_city_pack_id_city_packs"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_hospitals")),
    )
    op.create_index(op.f("ix_hospitals_city_pack_id"), "hospitals", ["city_pack_id"], unique=False)
    op.create_index(
        "idx_hospitals_location",
        "hospitals",
        ["location"],
        unique=False,
        postgresql_using="gist",
    )

    op.create_table(
        "flood_zones",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("city_pack_id", sa.String(length=64), nullable=False),
        sa.Column("name", sa.String(length=200), nullable=False),
        sa.Column("hazard_type", hazard_type_enum, nullable=False),
        sa.Column("severity_tier", flood_severity_enum, nullable=False),
        sa.Column("default_penalty_seconds", sa.Integer(), nullable=False),
        sa.Column(
            "centroid",
            geoalchemy2.types.Geometry(
                geometry_type="POINT",
                srid=4326,
                from_text="ST_GeomFromEWKT",
                name="geometry",
                spatial_index=False,
            ),
            nullable=False,
        ),
        sa.Column(
            "geometry",
            geoalchemy2.types.Geometry(
                geometry_type="POLYGON",
                srid=4326,
                from_text="ST_GeomFromEWKT",
                name="geometry",
                spatial_index=False,
            ),
            nullable=False,
        ),
        sa.Column("historical_note", sa.Text(), nullable=False),
        sa.Column("elevation_m", sa.Float(), nullable=True),
        sa.Column("seasonal_active", sa.Boolean(), nullable=False),
        sa.Column("valid_until", sa.DateTime(timezone=True), nullable=True),
        sa.Column("operational_state", operational_state_enum, nullable=False),
        sa.Column("data_provenance", data_provenance_enum, nullable=False),
        sa.Column("sources", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "default_penalty_seconds >= 60 AND default_penalty_seconds <= 10000",
            name=op.f("ck_flood_zones_penalty_seconds_range"),
        ),
        sa.ForeignKeyConstraint(
            ["city_pack_id"],
            ["city_packs.id"],
            name=op.f("fk_flood_zones_city_pack_id_city_packs"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_flood_zones")),
    )
    op.create_index(
        op.f("ix_flood_zones_city_pack_id"), "flood_zones", ["city_pack_id"], unique=False
    )
    op.create_index(
        "idx_flood_zones_centroid",
        "flood_zones",
        ["centroid"],
        unique=False,
        postgresql_using="gist",
    )
    op.create_index(
        "idx_flood_zones_geometry",
        "flood_zones",
        ["geometry"],
        unique=False,
        postgresql_using="gist",
    )

    op.create_table(
        "corridors",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("city_pack_id", sa.String(length=64), nullable=False),
        sa.Column("name", sa.String(length=200), nullable=False),
        sa.Column("road_class", corridor_road_class_enum, nullable=False),
        sa.Column("connects", sa.String(length=255), nullable=False),
        sa.Column(
            "reference_point",
            geoalchemy2.types.Geometry(
                geometry_type="POINT",
                srid=4326,
                from_text="ST_GeomFromEWKT",
                name="geometry",
                spatial_index=False,
            ),
            nullable=False,
        ),
        sa.Column(
            "geometry",
            geoalchemy2.types.Geometry(
                geometry_type="LINESTRING",
                srid=4326,
                from_text="ST_GeomFromEWKT",
                name="geometry",
                spatial_index=False,
            ),
            nullable=True,
        ),
        sa.Column("base_travel_seconds", sa.Integer(), nullable=True),
        sa.Column("length_meters", sa.Integer(), nullable=True),
        sa.Column("sources", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "base_travel_seconds IS NULL OR base_travel_seconds >= 0",
            name=op.f("ck_corridors_base_travel_seconds_nonneg"),
        ),
        sa.CheckConstraint(
            "length_meters IS NULL OR length_meters >= 0",
            name=op.f("ck_corridors_length_meters_nonneg"),
        ),
        sa.ForeignKeyConstraint(
            ["city_pack_id"],
            ["city_packs.id"],
            name=op.f("fk_corridors_city_pack_id_city_packs"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_corridors")),
    )
    op.create_index(op.f("ix_corridors_city_pack_id"), "corridors", ["city_pack_id"], unique=False)
    op.create_index(
        "idx_corridors_reference_point",
        "corridors",
        ["reference_point"],
        unique=False,
        postgresql_using="gist",
    )
    op.create_index(
        "idx_corridors_geometry",
        "corridors",
        ["geometry"],
        unique=False,
        postgresql_using="gist",
    )

    op.create_table(
        "transfers",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("city_pack_id", sa.String(length=64), nullable=False),
        sa.Column("acuity", acuity_level_enum, nullable=False),
        sa.Column("age_band", age_band_enum, nullable=False),
        sa.Column("required_capability", sa.String(length=64), nullable=False),
        sa.Column("required_capabilities", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("chief_complaint_scrubbed", sa.String(length=500), nullable=False),
        sa.Column("ambulance_unit_id", sa.String(length=64), nullable=True),
        sa.Column(
            "origin",
            geoalchemy2.types.Geometry(
                geometry_type="POINT",
                srid=4326,
                from_text="ST_GeomFromEWKT",
                name="geometry",
                spatial_index=False,
            ),
            nullable=False,
        ),
        sa.Column("selected_hospital_id", sa.String(length=64), nullable=True),
        sa.Column("status", transfer_status_enum, nullable=False),
        sa.Column("ttdc_total_seconds", sa.Integer(), nullable=True),
        sa.Column("ttdc_breakdown", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("confidence_tier", confidence_tier_enum, nullable=True),
        sa.Column("route_provider", sa.String(length=64), nullable=True),
        sa.Column("idempotency_key", sa.String(length=128), nullable=True),
        sa.Column("handover_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("purge_after", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "ttdc_total_seconds IS NULL OR ttdc_total_seconds >= 0",
            name=op.f("ck_transfers_ttdc_total_nonneg"),
        ),
        sa.ForeignKeyConstraint(
            ["city_pack_id"],
            ["city_packs.id"],
            name=op.f("fk_transfers_city_pack_id_city_packs"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["selected_hospital_id"],
            ["hospitals.id"],
            name=op.f("fk_transfers_selected_hospital_id_hospitals"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_transfers")),
        sa.UniqueConstraint("idempotency_key", name=op.f("uq_transfers_idempotency_key")),
    )
    op.create_index(op.f("ix_transfers_city_pack_id"), "transfers", ["city_pack_id"], unique=False)
    op.create_index(
        op.f("ix_transfers_selected_hospital_id"),
        "transfers",
        ["selected_hospital_id"],
        unique=False,
    )
    op.create_index(
        "ix_transfers_status_purge_after", "transfers", ["status", "purge_after"], unique=False
    )
    op.create_index(
        "idx_transfers_origin",
        "transfers",
        ["origin"],
        unique=False,
        postgresql_using="gist",
    )

    op.create_table(
        "icu_beds",
        sa.Column("id", sa.String(length=96), nullable=False),
        sa.Column("hospital_id", sa.String(length=64), nullable=False),
        sa.Column("bed_class", bed_class_enum, nullable=False),
        sa.Column("state", bed_lock_state_enum, nullable=False),
        sa.Column("locked_by_transfer_id", sa.String(length=64), nullable=True),
        sa.Column("lock_expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("data_provenance", data_provenance_enum, nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint("version >= 1", name=op.f("ck_icu_beds_version_positive")),
        sa.ForeignKeyConstraint(
            ["hospital_id"],
            ["hospitals.id"],
            name=op.f("fk_icu_beds_hospital_id_hospitals"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["locked_by_transfer_id"],
            ["transfers.id"],
            name=op.f("fk_icu_beds_locked_by_transfer_id_transfers"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_icu_beds")),
    )
    op.create_index(op.f("ix_icu_beds_hospital_id"), "icu_beds", ["hospital_id"], unique=False)
    op.create_index(
        op.f("ix_icu_beds_locked_by_transfer_id"),
        "icu_beds",
        ["locked_by_transfer_id"],
        unique=False,
    )
    op.create_index(
        "ix_icu_beds_available_lookup",
        "icu_beds",
        ["hospital_id", "bed_class"],
        unique=False,
        postgresql_where=sa.text("state = 'AVAILABLE'"),
    )
    op.create_index(
        "ix_icu_beds_state_lock_expires",
        "icu_beds",
        ["state", "lock_expires_at"],
        unique=False,
    )

    op.create_table(
        "bed_lock_events",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("bed_id", sa.String(length=96), nullable=False),
        sa.Column("transfer_id", sa.String(length=64), nullable=False),
        sa.Column("from_state", bed_lock_state_enum, nullable=False),
        sa.Column("to_state", bed_lock_state_enum, nullable=False),
        sa.Column("actor_role", actor_role_enum, nullable=False),
        sa.Column("reason", sa.String(length=240), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["bed_id"],
            ["icu_beds.id"],
            name=op.f("fk_bed_lock_events_bed_id_icu_beds"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["transfer_id"],
            ["transfers.id"],
            name=op.f("fk_bed_lock_events_transfer_id_transfers"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_bed_lock_events")),
    )
    op.create_index(op.f("ix_bed_lock_events_bed_id"), "bed_lock_events", ["bed_id"], unique=False)
    op.create_index(
        op.f("ix_bed_lock_events_transfer_id"), "bed_lock_events", ["transfer_id"], unique=False
    )
    op.create_index(
        "ix_bed_lock_events_transfer_created",
        "bed_lock_events",
        ["transfer_id", "created_at"],
        unique=False,
    )

    op.create_table(
        "pre_alerts",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("transfer_id", sa.String(length=64), nullable=False),
        sa.Column("hospital_id", sa.String(length=64), nullable=False),
        sa.Column(
            "sse_seq",
            sa.BigInteger(),
            sa.Identity(always=False, start=1),
            nullable=False,
        ),
        sa.Column("bay_status", bay_prep_status_enum, nullable=False),
        sa.Column("acuity", acuity_level_enum, nullable=False),
        sa.Column("required_capability", sa.String(length=64), nullable=False),
        sa.Column("ambulance_unit_id", sa.String(length=64), nullable=True),
        sa.Column("eta_seconds", sa.Integer(), nullable=False),
        sa.Column("lock_expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("scrubbed_summary", sa.String(length=500), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint("eta_seconds >= 0", name=op.f("ck_pre_alerts_eta_seconds_nonneg")),
        sa.ForeignKeyConstraint(
            ["hospital_id"],
            ["hospitals.id"],
            name=op.f("fk_pre_alerts_hospital_id_hospitals"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["transfer_id"],
            ["transfers.id"],
            name=op.f("fk_pre_alerts_transfer_id_transfers"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_pre_alerts")),
        sa.UniqueConstraint("sse_seq", name=op.f("uq_pre_alerts_sse_seq")),
    )
    op.create_index(op.f("ix_pre_alerts_hospital_id"), "pre_alerts", ["hospital_id"], unique=False)
    op.create_index(op.f("ix_pre_alerts_transfer_id"), "pre_alerts", ["transfer_id"], unique=False)
    op.create_index(
        "ix_pre_alerts_hospital_sse_seq",
        "pre_alerts",
        ["hospital_id", "sse_seq"],
        unique=False,
    )

    op.create_table(
        "audit_logs",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("actor_id", sa.String(length=128), nullable=True),
        sa.Column("actor_role", actor_role_enum, nullable=False),
        sa.Column("action", sa.String(length=120), nullable=False),
        sa.Column("resource_type", sa.String(length=64), nullable=False),
        sa.Column("resource_id", sa.String(length=64), nullable=False),
        sa.Column("meta", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_audit_logs")),
    )
    op.create_index(op.f("ix_audit_logs_action"), "audit_logs", ["action"], unique=False)
    op.create_index(op.f("ix_audit_logs_created_at"), "audit_logs", ["created_at"], unique=False)
    op.create_index(
        "ix_audit_logs_resource_created",
        "audit_logs",
        ["resource_type", "resource_id", "created_at"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index("ix_audit_logs_resource_created", table_name="audit_logs")
    op.drop_index(op.f("ix_audit_logs_created_at"), table_name="audit_logs")
    op.drop_index(op.f("ix_audit_logs_action"), table_name="audit_logs")
    op.drop_table("audit_logs")

    op.drop_index("ix_pre_alerts_hospital_sse_seq", table_name="pre_alerts")
    op.drop_index(op.f("ix_pre_alerts_transfer_id"), table_name="pre_alerts")
    op.drop_index(op.f("ix_pre_alerts_hospital_id"), table_name="pre_alerts")
    op.drop_table("pre_alerts")

    op.drop_index("ix_bed_lock_events_transfer_created", table_name="bed_lock_events")
    op.drop_index(op.f("ix_bed_lock_events_transfer_id"), table_name="bed_lock_events")
    op.drop_index(op.f("ix_bed_lock_events_bed_id"), table_name="bed_lock_events")
    op.drop_table("bed_lock_events")

    op.drop_index("ix_icu_beds_state_lock_expires", table_name="icu_beds")
    op.drop_index("ix_icu_beds_available_lookup", table_name="icu_beds")
    op.drop_index(op.f("ix_icu_beds_locked_by_transfer_id"), table_name="icu_beds")
    op.drop_index(op.f("ix_icu_beds_hospital_id"), table_name="icu_beds")
    op.drop_table("icu_beds")

    op.drop_index("idx_transfers_origin", table_name="transfers", postgresql_using="gist")
    op.drop_index("ix_transfers_status_purge_after", table_name="transfers")
    op.drop_index(op.f("ix_transfers_selected_hospital_id"), table_name="transfers")
    op.drop_index(op.f("ix_transfers_city_pack_id"), table_name="transfers")
    op.drop_table("transfers")

    op.drop_index("idx_corridors_geometry", table_name="corridors", postgresql_using="gist")
    op.drop_index("idx_corridors_reference_point", table_name="corridors", postgresql_using="gist")
    op.drop_index(op.f("ix_corridors_city_pack_id"), table_name="corridors")
    op.drop_table("corridors")

    op.drop_index("idx_flood_zones_geometry", table_name="flood_zones", postgresql_using="gist")
    op.drop_index("idx_flood_zones_centroid", table_name="flood_zones", postgresql_using="gist")
    op.drop_index(op.f("ix_flood_zones_city_pack_id"), table_name="flood_zones")
    op.drop_table("flood_zones")

    op.drop_index("idx_hospitals_location", table_name="hospitals", postgresql_using="gist")
    op.drop_index(op.f("ix_hospitals_city_pack_id"), table_name="hospitals")
    op.drop_table("hospitals")

    op.drop_index("idx_city_packs_bbox", table_name="city_packs", postgresql_using="gist")
    op.drop_index(op.f("ix_city_packs_slug"), table_name="city_packs")
    op.drop_table("city_packs")

    bind = op.get_bind()
    for enum_type in reversed(ALL_ENUMS):
        enum_type.drop(bind, checkfirst=True)
