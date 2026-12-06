from datetime import datetime, timezone

from sqlalchemy import or_, select
from sqlalchemy.orm import Session, joinedload

from app.models.user import PasswordResetToken, StudentProfile, User


def ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


class UserRepository:
    """Data-access layer for User, StudentProfile, and PasswordResetToken."""

    def __init__(self, db: Session) -> None:
        self.db = db

    def get_by_id(self, user_id: int) -> User | None:
        stmt = (
            select(User)
            .options(joinedload(User.profile))
            .where(User.id == user_id)
        )
        return self.db.scalar(stmt)

    def get_by_email(self, email: str) -> User | None:
        stmt = (
            select(User)
            .options(joinedload(User.profile))
            .where(User.email == email)
        )
        return self.db.scalar(stmt)

    def get_by_phone(self, phone_number: str) -> User | None:
        stmt = (
            select(User)
            .options(joinedload(User.profile))
            .where(User.phone_number == phone_number)
        )
        return self.db.scalar(stmt)

    def get_by_email_or_phone(self, email: str | None, phone_number: str | None) -> User | None:
        conditions = []
        if email:
            conditions.append(User.email == email)
        if phone_number:
            conditions.append(User.phone_number == phone_number)
        if not conditions:
            return None
        stmt = (
            select(User)
            .options(joinedload(User.profile))
            .where(or_(*conditions))
        )
        return self.db.scalar(stmt)

    def create_user_with_profile(
        self,
        *,
        email: str,
        phone_number: str,
        password_hash: str,
        full_name: str,
        college: str,
        home_state: str,
        preferred_language: str,
    ) -> User:
        user = User(
            email=email,
            phone_number=phone_number,
            password_hash=password_hash,
            is_active=True,
        )
        profile = StudentProfile(
            user=user,
            full_name=full_name,
            college=college,
            home_state=home_state,
            preferred_language=preferred_language,
            target_city="Chennai",
        )
        self.db.add(user)
        self.db.add(profile)
        self.db.commit()
        self.db.refresh(user)
        self.db.refresh(profile)
        return user

    def update_user_phone(self, user: User, phone_number: str) -> User:
        user.phone_number = phone_number
        self.db.add(user)
        self.db.commit()
        self.db.refresh(user)
        return user

    def update_profile(
        self,
        profile: StudentProfile,
        *,
        full_name: str,
        college: str,
        home_state: str,
        preferred_language: str,
        target_city: str,
    ) -> StudentProfile:
        profile.full_name = full_name
        profile.college = college
        profile.home_state = home_state
        profile.preferred_language = preferred_language
        profile.target_city = target_city
        self.db.add(profile)
        self.db.commit()
        self.db.refresh(profile)
        return profile

    def create_reset_token(
        self, *, user_id: int, token_hash: str, expires_at: datetime
    ) -> PasswordResetToken:
        prior_unused = list(
            self.db.scalars(
                select(PasswordResetToken).where(
                    PasswordResetToken.user_id == user_id,
                    PasswordResetToken.used.is_(False),
                )
            ).all()
        )
        for prior in prior_unused:
            prior.used = True
            self.db.add(prior)

        reset_record = PasswordResetToken(
            user_id=user_id,
            token_hash=token_hash,
            expires_at=expires_at,
            used=False,
        )
        self.db.add(reset_record)
        self.db.commit()
        self.db.refresh(reset_record)
        return reset_record

    def get_valid_reset_token(self, token_hash: str) -> PasswordResetToken | None:
        stmt = select(PasswordResetToken).where(
            PasswordResetToken.token_hash == token_hash,
            PasswordResetToken.used.is_(False),
        )
        record = self.db.scalar(stmt)
        if not record:
            return None
        if ensure_utc(record.expires_at) <= datetime.now(timezone.utc):
            return None
        return record

    def reset_password_with_token(
        self, *, user: User, reset_record: PasswordResetToken, new_password_hash: str
    ) -> None:
        user.password_hash = new_password_hash
        reset_record.used = True
        self.db.add(user)
        self.db.add(reset_record)
        self.db.commit()
