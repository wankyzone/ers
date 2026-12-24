# ERS API Documentation

Welcome to the ERS Backend API documentation.

This directory contains the developer documentation for the backend services that power the Errand Runner System (ERS).

---

## Current Documentation

| Document | Description |
|----------|-------------|
| `kyc.md` | Runner verification workflow and KYC profile creation |
| `storage.md` | Secure document upload and storage |
| `admin.md` | Administrative document retrieval |

---

## Current API Flow

```text
Runner
   │
   ▼
POST /api/kyc/verify
   │
   ▼
Create Pending Verification
   │
   ▼
POST /api/storage/upload
   │
   ▼
Upload Verification Documents
   │
   ▼
Administrator
   │
   ▼
GET /api/admin/kyc/:id/documents
   │
   ▼
Generate Signed URLs
```

---

## Authentication

KYC and storage requests require a verified Supabase bearer token. Applicant
identity is derived from the token; caller-supplied `x-user-id` and role values
are not trusted. Admin KYC routes additionally require the authenticated
profile's `admin` role.

## Runner KYC deployment

Apply `supabase/migrations/20261129123700_secure_runner_kyc_provisioning.sql`
through the repository's normal migration process before deploying the
updated API and mobile app. The migration reasserts the customer-only signup
profile trigger and RLS rules, adds service-role-only atomic KYC submission,
approval, and rejection functions, and provisions runner records only after
admin approval. Do not expose these functions to `authenticated` or `anon`.

The mobile signup selection is stored only as `requested_role` intent; the
database trigger always creates an unverified client profile. The website's
customer identity migration uses the same client-only profile behavior.

---

## Storage Architecture

ERS follows a secure storage model:

- Documents are stored in a private Supabase Storage bucket.
- Database records contain storage object paths only.
- Signed URLs are generated only when access is required.
- Public URLs are never stored.

---

## Error Handling

The API follows these principles:

- Consistent JSON responses.
- User-friendly error messages.
- Internal provider errors are never exposed.
- Contextual server-side logging for debugging.

---

## Security

Current security features include:

- Private storage buckets
- Signed URL generation
- Upload validation
- File size limits
- MIME type validation

Planned improvements include:

- JWT authentication
- Role-based authorization
- Rate limiting
- Malware scanning
- Audit logging

---

## Development Status

| Module | Status |
|---------|--------|
| KYC API | ✅ Complete |
| Storage API | ✅ Complete |
| Admin API | ✅ Complete |

---

## Documentation Standards

When adding new endpoints:

1. Document the endpoint before merging.
2. Include request and response examples.
3. List all status codes.
4. Document authentication requirements.
5. Keep documentation synchronized with implementation.

Following these standards ensures the documentation remains accurate and useful as ERS evolves.