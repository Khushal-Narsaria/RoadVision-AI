from __future__ import annotations

import hmac

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlmodel import Session, select

from ..db import get_session
from ..models import LoginIn, RegisterIn, Role, TokenOut, User, UserOut
from ..security import create_token, current_user, hash_password, rate_limit, verify_password

router = APIRouter(prefix="/api/auth", tags=["auth"])

# Used to spend the same bcrypt time on unknown emails (no account enumeration by timing).
_DUMMY_HASH = hash_password("timing-equaliser-not-a-real-password")


def user_out(user: User) -> UserOut:
    return UserOut(id=user.id, email=user.email, name=user.name, role=user.role)


def token_for(request: Request, user: User) -> TokenOut:
    s = request.app.state.settings
    return TokenOut(access_token=create_token(user, s.secret_key, s.token_ttl_minutes), user=user_out(user))


@router.post("/register", response_model=TokenOut, status_code=201, dependencies=[Depends(rate_limit("auth", 10, 60))])
def register(body: RegisterIn, request: Request, session: Session = Depends(get_session)) -> TokenOut:
    email = body.email.lower()
    if session.exec(select(User).where(User.email == email)).first():
        raise HTTPException(status.HTTP_409_CONFLICT, "An account with this email already exists")
    role = Role.citizen
    if body.invite_code:
        expected = request.app.state.settings.authority_invite_code
        if not expected or not hmac.compare_digest(body.invite_code, expected):
            raise HTTPException(status.HTTP_403_FORBIDDEN, "Invalid authority invite code")
        role = Role.authority
    user = User(email=email, name=body.name, password_hash=hash_password(body.password), role=role)
    session.add(user)
    session.commit()
    session.refresh(user)
    return token_for(request, user)


@router.post("/login", response_model=TokenOut, dependencies=[Depends(rate_limit("auth", 10, 60))])
def login(body: LoginIn, request: Request, session: Session = Depends(get_session)) -> TokenOut:
    user = session.exec(select(User).where(User.email == body.email.lower())).first()
    ok = verify_password(body.password, user.password_hash if user else _DUMMY_HASH)
    if not user or not ok:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Email or password is incorrect")
    return token_for(request, user)


@router.get("/me", response_model=UserOut)
def me(user: User = Depends(current_user)) -> UserOut:
    return user_out(user)
