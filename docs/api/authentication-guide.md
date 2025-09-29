# Authentication Guide

## Overview
The Task Management API uses JWT-based authentication with access and refresh tokens. This guide provides comprehensive documentation for testing and using the authentication endpoints.

## Seeded Test Users

The following users are automatically created when the database is seeded:

| Email | Password | Role | Description |
|-------|----------|------|-------------|
| `admin@taskmanager.com` | `SecurePassword123!` | Admin | Full system access |
| `john.doe@example.com` | `SecurePassword123!` | User | Regular verified user |
| `jane.smith@example.com` | `SecurePassword123!` | User | Regular verified user |
| `bob.wilson@example.com` | `SecurePassword123!` | User | Regular verified user |
| `newuser@example.com` | `SecurePassword123!` | User | Unverified user |
| `test.user@example.com` | `TestPassword123!` | User | Test user for API testing |

## Authentication Endpoints

### Register New User
```bash
# Create a JSON file with user data
cat > register.json <<EOF
{
  "email": "newuser@example.com",
  "password": "MySecurePass123!",
  "name": "New User"
}
EOF

# Send registration request
curl -X POST http://localhost:3000/api/v1/auth/register \
  -H "Content-Type: application/json" \
  -d @register.json
```

**Response:**
```json
{
  "accessToken": "eyJhbGciOiJI...",
  "refreshToken": "uuid-refresh-token",
  "expiresAt": 1234567890,
  "tokenType": "Bearer",
  "user": {
    "id": "uuid",
    "email": "newuser@example.com",
    "firstName": "New",
    "lastName": "User",
    "isVerified": true,
    "isActive": true
  }
}
```

### Login
```bash
# Create a JSON file with credentials
cat > login.json <<EOF
{
  "email": "john.doe@example.com",
  "password": "SecurePassword123!"
}
EOF

# Send login request
curl -X POST http://localhost:3000/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d @login.json
```

### Using Authenticated Endpoints
```bash
# Save the access token from login/register response
export TOKEN="your-access-token-here"

# Use the token in subsequent requests
curl -H "Authorization: Bearer $TOKEN" \
  http://localhost:3000/api/v1/users/me
```

### Refresh Token
```bash
# Create a JSON file with refresh token
cat > refresh.json <<EOF
{
  "refreshToken": "your-refresh-token-uuid"
}
EOF

# Send refresh request
curl -X POST http://localhost:3000/api/v1/auth/refresh \
  -H "Content-Type: application/json" \
  -d @refresh.json
```

### Logout
```bash
curl -X POST http://localhost:3000/api/v1/auth/logout \
  -H "Authorization: Bearer $TOKEN"
```

## Testing Authentication

### Quick Test Script
Use the following script to test authentication flow:

```bash
#!/bin/bash
# test-auth.sh

# Test with seeded user
echo "Testing login with john.doe@example.com"
curl -s -X POST http://localhost:3000/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"john.doe@example.com","password":"SecurePassword123!"}' \
  | python3 -m json.tool

# Test with test user
echo "Testing login with test.user@example.com"
curl -s -X POST http://localhost:3000/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"test.user@example.com","password":"TestPassword123!"}' \
  | python3 -m json.tool
```

### Using Development Utilities
For programmatic testing without shell escaping issues:

```typescript
import { DevAuthUtils } from '@common/api-testing';

// Login with test user
const session = await DevAuthUtils.quickLogin({
  email: 'test.user@example.com',
  password: 'TestPassword123!'
});

// Use authenticated API client
const profile = await session.api.users.getProfile();
console.log('User profile:', profile);
```

## Common Issues and Troubleshooting

### Invalid Credentials (401)
**Problem:** Login fails with "Invalid credentials" error.

**Common Causes:**
- Wrong password - check the seeded users table above
- User doesn't exist - verify the email address
- User not verified (if email verification is enabled)

**Solution:**
1. Verify the exact email and password from the seeded users list
2. For test.user@example.com, use `TestPassword123!` (not `TestPass123!`)
3. For other seeded users, use `SecurePassword123!`

### User Already Exists (409)
**Problem:** Registration fails with "User with this email already exists".

**Solution:**
1. Use a different email address
2. Or login with the existing user's credentials
3. Or reset the database: `npx prisma migrate reset --force`

### Token Invalid (401)
**Problem:** Protected endpoints return "Invalid access token".

**Common Causes:**
- Token has expired (15 minutes for access tokens)
- Token signature doesn't match (JWT secret changed)
- Malformed token

**Solution:**
1. Get a fresh token by logging in again
2. Use the refresh token endpoint to get a new access token
3. Ensure you're using the exact token from the response (no extra spaces or quotes)

### Token Expired
**Problem:** API returns "Token has expired".

**Solution:**
```bash
# Use refresh token to get new access token
curl -X POST http://localhost:3000/api/v1/auth/refresh \
  -H "Content-Type: application/json" \
  -d '{"refreshToken":"your-refresh-token"}'
```

## Security Notes

### Development Environment
- Email verification is disabled when `EMAIL_ENABLED=false`
- Users are auto-verified on registration
- Passwords must meet complexity requirements:
  - Minimum 8 characters
  - At least one uppercase letter
  - At least one lowercase letter
  - At least one number
  - At least one special character

### Token Lifetimes
- **Access Token:** 15 minutes
- **Refresh Token:** 7 days
- **Remember Me:** Extends refresh token to 30 days

### Password Storage
- Passwords are hashed using Argon2
- Plain text passwords are never stored
- Password comparison is timing-safe

## API Testing Best Practices

### Use Files for JSON Data
To avoid shell escaping issues with special characters:

```bash
# Good: Use files for complex data
echo '{"email":"test@example.com","password":"P@$$w0rd!"}' > data.json
curl -d @data.json -H "Content-Type: application/json" http://localhost:3000/api/v1/auth/login

# Avoid: Inline JSON with special characters can cause escaping issues
curl -d '{"password":"P@$$w0rd!"}' ...  # Shell might interpret special characters
```

### Store Tokens Properly
```bash
# Save full response
RESPONSE=$(curl -s -X POST http://localhost:3000/api/v1/auth/login -d @login.json -H "Content-Type: application/json")

# Extract token using jq (if available)
TOKEN=$(echo $RESPONSE | jq -r .accessToken)

# Or save to file for later use
echo $RESPONSE > auth-response.json
```

### Test Different Scenarios
Always test:
1. Valid login with correct credentials
2. Invalid login with wrong password
3. Registration of new user
4. Token refresh flow
5. Logout functionality
6. Expired token handling

## Related Documentation
- [API Testing Guide](./testing.md)
- [Security Best Practices](../security/best-practices.md)
- [Database Seed Documentation](../database/seeding.md)