from sqlalchemy import Boolean, Column, DateTime, Integer, JSON, LargeBinary, String, text
from sqlalchemy.sql import func

from app.database import Base


class Inspection(Base):
    __tablename__ = "inspections"

    id = Column(Integer, primary_key=True, index=True)
    image_path = Column(String, nullable=False)
    annotated_image_path = Column(String, nullable=True)
    image_bytes = Column(LargeBinary, nullable=True)
    annotated_image_bytes = Column(LargeBinary, nullable=True)
    section = Column(String, nullable=False, index=True)
    defects = Column(JSON, nullable=False, default=list)
    suggestion = Column(String, nullable=False, index=True)
    final_decision = Column(String, nullable=True, index=True)
    is_sample = Column(Boolean, nullable=False, default=False, server_default=text("false"))
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    reviewed_at = Column(DateTime(timezone=True), nullable=True)
