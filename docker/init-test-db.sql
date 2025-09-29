-- Create test database if it doesn't exist
-- This script runs when PostgreSQL container starts

CREATE DATABASE taskdb_test;

-- Grant permissions to the user
GRANT ALL PRIVILEGES ON DATABASE taskdb_test TO "user";