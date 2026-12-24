# Admin KYC API

## Authentication

Every endpoint requires a valid Supabase access token for a profile with the
`admin` role. Applicant-supplied role metadata and `x-user-id` headers do not
authorize access.

## Endpoints

| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/admin/kyc` | List pending KYC applications. |
| GET | `/api/admin/kyc/:id/documents` | Return short-lived signed document URLs. |
| POST | `/api/admin/kyc/:id/approve` | Approve a pending runner application. |
| POST | `/api/admin/kyc/:id/reject` | Reject a pending runner application. |

Approval uses one database RPC transaction to update KYC status, mark the
profile verified and assign the runner role, upsert `public.users`, and create
an unavailable `runners` row. Any database failure rolls back the full
operation. Rejection also uses one transaction, preserves the support-based
resubmission policy, clears verification, and leaves the runner unavailable.

### Reject request

```json
{
  "reason": "Uploaded documents are unreadable."
}
```

An empty reason or a non-pending application is rejected. Approval and
rejection are administrator-only; application clients cannot invoke the
database functions directly.
