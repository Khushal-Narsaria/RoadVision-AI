import io

from PIL import Image

from tests.conftest import jpeg_bytes, login


def submit(client, headers, **fields):
    photo = fields.pop("_photo", None) or jpeg_bytes()
    data = {"lat": "13.05", "lng": "80.25", "severity": "severe", "damage_type": "pothole", "address": "Test Rd"}
    data.update(fields)
    files = {"photo": ("road.jpg", photo, "image/jpeg")}
    return client.post("/api/reports", data=data, files=files, headers=headers)


def test_public_list_hides_reporter_identity(client):
    r = client.get("/api/reports")
    assert r.status_code == 200
    rows = r.json()
    assert len(rows) == 24
    assert all("reporter_id" not in row and "email" not in str(row) for row in rows)
    assert rows[0]["created_at"].endswith("Z")
    assert rows == sorted(rows, key=lambda x: x["created_at"], reverse=True)


def test_filters(client, citizen):
    crit = client.get("/api/reports", params={"severity": "critical", "open": "true"}).json()
    assert crit and all(r["severity"] == "critical" and r["status"] != "resolved" for r in crit)
    mine = client.get("/api/reports", params={"mine": "true"}, headers=citizen).json()
    assert mine and all(r["is_mine"] for r in mine)
    assert client.get("/api/reports", params={"mine": "true"}).status_code == 401
    assert client.get("/api/reports", params={"limit": 0}).status_code == 422


def test_create_report_with_photo(client, citizen):
    r = submit(client, citizen, description="  Big one  ")
    assert r.status_code == 201, r.text
    body = r.json()
    assert body["code"].startswith("RV-") and body["status"] == "reported" and body["is_mine"]
    assert body["description"] == "Big one"
    assert [e["to_status"] for e in body["events"]] == ["reported"]
    photo = client.get(body["photo_url"])
    assert photo.status_code == 200 and photo.headers["content-type"] == "image/jpeg"
    assert Image.open(io.BytesIO(photo.content)).format == "JPEG"


def test_photo_exif_is_stripped(client, citizen):
    img = Image.new("RGB", (200, 200), (120, 120, 120))
    exif = Image.Exif()
    exif[0x010F] = "SecretCam"  # Make
    buf = io.BytesIO()
    img.save(buf, format="JPEG", exif=exif)
    body = submit(client, citizen, _photo=buf.getvalue()).json()
    stored = Image.open(io.BytesIO(client.get(body["photo_url"]).content))
    assert not stored.getexif()


def test_create_requires_auth(client):
    assert submit(client, {}).status_code == 401


def test_rejects_non_image_and_oversize(client, citizen):
    r = client.post(
        "/api/reports",
        data={"lat": "1", "lng": "1", "severity": "minor", "damage_type": "other"},
        files={"photo": ("x.jpg", b"not an image at all", "image/jpeg")},
        headers=citizen,
    )
    assert r.status_code == 415
    gif = io.BytesIO()
    Image.new("RGB", (10, 10)).save(gif, format="GIF")
    assert submit(client, citizen, _photo=gif.getvalue()).status_code == 415
    big = io.BytesIO()
    Image.effect_noise((1400, 1400), 80).convert("RGB").save(big, format="PNG")
    assert len(big.getvalue()) > 1024 * 1024
    assert submit(client, citizen, _photo=big.getvalue()).status_code == 413


def test_rejects_bad_fields(client, citizen):
    assert submit(client, citizen, lat="123").status_code == 422
    assert submit(client, citizen, severity="apocalyptic").status_code == 422
    assert submit(client, citizen, damage_type="sinkhole").status_code == 422
    assert submit(client, citizen, description="x" * 1001).status_code == 422


def test_status_workflow(client, citizen, authority):
    rid = submit(client, citizen).json()["id"]
    url = f"/api/reports/{rid}/status"
    assert client.patch(url, json={"status": "verified"}, headers=citizen).status_code == 403
    assert client.patch(url, json={"status": "resolved"}, headers=authority).status_code == 409
    assert client.patch(url, json={"status": "verified", "note": "Seen"}, headers=authority).status_code == 200
    assert client.patch(url, json={"status": "in_progress"}, headers=authority).status_code == 422
    r = client.patch(url, json={"status": "in_progress", "assigned_team": "Crew 4"}, headers=authority)
    assert r.json()["assigned_team"] == "Crew 4"
    done = client.patch(url, json={"status": "resolved", "note": "Patched"}, headers=authority).json()
    assert done["status"] == "resolved" and done["resolved_at"]
    assert [e["to_status"] for e in done["events"]] == ["reported", "verified", "in_progress", "resolved"]
    assert done["events"][-1]["actor_name"] == "Demo Ward Engineer"
    reopened = client.patch(url, json={"status": "in_progress"}, headers=authority).json()
    assert reopened["resolved_at"] is None


def test_withdraw_rules(client, citizen, authority):
    rid = submit(client, citizen).json()["id"]
    other = login(client, "neighbour@example.com")
    assert client.delete(f"/api/reports/{rid}", headers=other).status_code == 403
    assert client.delete(f"/api/reports/{rid}", headers=citizen).status_code == 204
    assert client.get(f"/api/reports/{rid}").status_code == 404
    rid2 = submit(client, citizen).json()["id"]
    client.patch(f"/api/reports/{rid2}/status", json={"status": "verified"}, headers=authority)
    assert client.delete(f"/api/reports/{rid2}", headers=citizen).status_code == 409


def test_unknown_report(client, authority):
    assert client.get("/api/reports/9999").status_code == 404
    assert client.get("/api/reports/9999/photo").status_code == 404
    assert client.patch("/api/reports/9999/status", json={"status": "verified"}, headers=authority).status_code == 404
