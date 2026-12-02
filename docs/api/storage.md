# KYC Document Storage API

## Upload runner documents

**POST** `/api/storage/upload`

Accepts `multipart/form-data` for the authenticated user's own pending KYC
application. The API requires a valid Supabase access token and derives
ownership from the verified token. `x-user-id` is ignored and must not be used
as an authority.

### Request

```http
Authorization: Bearer <supabase-access-token>
Content-Type: multipart/form-data
```

At least one file is required. Each field accepts one file:

| Field | Document |
|---|---|
| `nin` | National identity document |
| `proofOfAddress` | Proof of address |
| `selfie` | Applicant selfie |

Allowed types are JPEG, PNG, WebP, and PDF. Each file is limited to 5 MB.
The API checks both the declared MIME type and the file signature before
writing to private storage. Only the authenticated applicant's pending KYC
record can receive the resulting object paths.

### Response

**HTTP 200**

```json
{
  "success": true,
  "message": "Documents uploaded successfully."
}
```

### Errors

- `400`: unsupported field/type, invalid file signature, file too large, or no
  pending application.
- `401`: missing, invalid, or expired Supabase access token.
- `403`: authenticated role is not eligible to submit documents.
- `500`: storage/database failure. Internal provider details are not returned.

## Administrator document access

Admins retrieve short-lived signed URLs through
`GET /api/admin/kyc/:id/documents`. This review path remains separate from
applicant uploads and requires an administrator session.
