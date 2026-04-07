-- Optional cleanup/compatibility patch for Barangay E-Docs
-- Run only if you want to reduce duplicate indexes and improve auditing.

-- Remove duplicate email indexes on residents (keep one unique index only)
-- ALTER TABLE residents DROP INDEX uq_residents_email;
-- ALTER TABLE residents DROP INDEX Email;

-- Remove duplicate email indexes on barangay_staff (keep one unique index only)
-- ALTER TABLE barangay_staff DROP INDEX uq_barangay_staff_email;
-- ALTER TABLE barangay_staff DROP INDEX uq_staff_email;

-- Remove duplicate reference indexes on requests (keep one unique index only)
-- ALTER TABLE requests DROP INDEX uq_requests_reference;

-- Add rejection note fields if you need staff comments later
-- ALTER TABLE requests ADD COLUMN RejectionReason TEXT NULL AFTER DateProcessed;
-- ALTER TABLE residents ADD COLUMN RejectionReason TEXT NULL AFTER ApprovedAt;

-- Keep current schema compatible with the backend files provided in this package.
