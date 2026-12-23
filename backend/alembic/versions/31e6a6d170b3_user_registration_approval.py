"""user registration approval

Revision ID: 31e6a6d170b3
Revises: 6f58fbe75dd7
Create Date: 2026-12-23 19:54:04.860455

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '31e6a6d170b3'
down_revision: Union[str, None] = '6f58fbe75dd7'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table('users', recreate='always') as batch_op:
        batch_op.add_column(sa.Column('approval_status', sa.String(length=16), server_default='approved', nullable=False))
        batch_op.add_column(sa.Column('approved_by_id', sa.Uuid(), nullable=True))
        batch_op.add_column(sa.Column('approved_at', sa.DateTime(timezone=True), nullable=True))
        batch_op.add_column(sa.Column('rejection_reason', sa.Text(), nullable=True))
        batch_op.create_index(batch_op.f('ix_users_approval_status'), ['approval_status'], unique=False)
        batch_op.create_foreign_key('fk_users_approved_by_id_users', 'users', ['approved_by_id'], ['id'])


def downgrade() -> None:
    with op.batch_alter_table('users', recreate='always') as batch_op:
        batch_op.drop_constraint('fk_users_approved_by_id_users', type_='foreignkey')
        batch_op.drop_index(batch_op.f('ix_users_approval_status'))
        batch_op.drop_column('rejection_reason')
        batch_op.drop_column('approved_at')
        batch_op.drop_column('approved_by_id')
        batch_op.drop_column('approval_status')
