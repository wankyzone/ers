# Runner Application and KYC API

## Runner registration

The mobile signup choice is application intent only. Signup metadata is not
used to assign application roles: new accounts receive a `client` profile with
`verified = false`. Completing KYC creates or updates a pending runner
application; it does not grant runner access.

## Submit or update an application

**POST** `/api/kyc/verify`

Requires a valid Supabase access token. The API derives the applicant ID from
that token and accepts client or legacy runner profiles that are not verified.
Do not send a user ID or role in the body.

### Request

```http
Authorization: Bearer <supabase-access-token>
Content-Type: application/json
```

```json
{
  "full_name": "Alex Runner",
  "phone": "+234 801 234 5678",
  "bvn": "12345678901",
  "bank_code": "058",
  "account_number": "0123456789",
  "account_name": "Alex Runner"
}
```

All six fields are required. The server validates the canonical snake_case
contract, phone format, 11-digit BVN and 10-digit account number. Additional
fields, including caller-supplied identity or role fields, are rejected.

### Response

**HTTP 200**

```json
{
  "success": true,
  "message": "KYC application submitted successfully.",
  "data": {
    "user_id": "<authenticated-user-id>",
    "status": "pending"
  }
}
```

The submission RPC serializes concurrent applications and preserves the
existing policy that approved applications cannot be changed and rejected
applications require support review before resubmission.

### Errors

- `400`: invalid payload, ineligible/verified account, or application cannot
  be changed.
- `401`: missing, invalid, or expired Supabase access token.
- `403`: account role is not eligible to apply.
- `500`: unexpected database or service failure.

## Application lifecycle

1. Register and authenticate. The profile remains a client and unverified.
2. Submit the KYC payload.
3. Upload at least one supporting document through
   [the Storage API](./storage.md).
4. An authenticated administrator approves or rejects the pending application.
5. Approval atomically verifies the profile, preserves its customer role, and
   provisions the corresponding `public.users` and unavailable `runners`
   records. Runner API capability is derived from the verified profile,
   approved KYC application, and provisioned runner record.

The KYC endpoint cannot set `profiles.role`, `profiles.verified`, or create
runner records.

## Read application status

**GET** `/api/kyc/status`

Requires a valid Supabase access token. The API derives the user ID from the
verified token and returns only that account's application state. It does not
return identity, banking, or document fields.

Possible `status` values are `not_applied`, `pending`, `approved`, and
`rejected`. A rejection response may include `rejection_reason` and
`rejected_at`. The response also includes server-derived `capabilities`:

```json
{
  "status": "approved",
  "capabilities": {
    "customer": true,
    "runner": true
  }
}
```

Runner capability remains false until the backend confirms all three trusted
records. The mobile app uses this response to gate runner navigation; backend
authorization independently enforces the same capability.

The capability migration has not been applied. The branch also contains
unapplied prerequisite migrations for profile names, atomic errand locations,
and runner KYC provisioning. Apply and verify those migrations in timestamp
order, followed by
`20261129130000_preserve_customer_runner_capabilities.sql`, only through the
approved deployment process before relying on the updated approval and
acceptance behavior.
