"""Record entered receipt discounts and the item amounts before allocation."""

import sqlalchemy as sa
from alembic import op

revision = "e96b081fcc32"
down_revision = "d81ac57e09f2"
branch_labels = None
depends_on = None


def upgrade():
    # Existing items already store the exact amount paid. No historical totals change.
    op.add_column("receipts", sa.Column("discount_type", sa.String(8), nullable=True))
    op.add_column("receipts", sa.Column("discount_value", sa.Numeric(12, 2), nullable=True))
    op.add_column("receipt_items", sa.Column("gross_total_minor", sa.BigInteger(), nullable=True))


def downgrade():
    op.drop_column("receipt_items", "gross_total_minor")
    op.drop_column("receipts", "discount_value")
    op.drop_column("receipts", "discount_type")
