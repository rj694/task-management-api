#!/bin/bash

# Task Management API Testing Helper
#
# This script provides convenient functions for testing the Task Management API
# with proper JSON escaping and authentication handling.
#
# Features:
# - Automatic JSON escaping for special characters
# - Token management and refresh
# - Pre-built common API operations
# - Error handling and helpful output
# - Cross-platform compatibility (Unix/Linux/macOS)
#
# Usage:
#   source scripts/test-api.sh
#   api_login "admin@taskmanager.com" "SecurePassword123!"
#   api_create_project "My Project" "A test project"
#   api_list_projects

set -euo pipefail

# Configuration
readonly API_BASE_URL="${API_BASE_URL:-http://localhost:3000/api}"
readonly API_HELPER_SCRIPT="$(dirname "${BASH_SOURCE[0]}")/api-helper.js"
readonly TOKEN_FILE="/tmp/taskapi_token_$$"
readonly DEBUG="${DEBUG:-false}"

# Colours for output
readonly RED='\033[0;31m'
readonly GREEN='\033[0;32m'
readonly YELLOW='\033[1;33m'
readonly BLUE='\033[0;34m'
readonly CYAN='\033[0;36m'
readonly NC='\033[0m' # No Colour

# Global token variable
API_TOKEN=""

#######################################
# Print coloured output
# Arguments:
#   $1 - Message to print
#   $2 - Colour (optional, default: none)
#######################################
print_message() {
    local message="$1"
    local colour="${2:-}"

    case "$colour" in
        "red")    echo -e "${RED}❌ ${message}${NC}" ;;
        "green")  echo -e "${GREEN}✅ ${message}${NC}" ;;
        "yellow") echo -e "${YELLOW}⚠️  ${message}${NC}" ;;
        "blue")   echo -e "${BLUE}ℹ️  ${message}${NC}" ;;
        "cyan")   echo -e "${CYAN}🔧 ${message}${NC}" ;;
        *)        echo "   ${message}" ;;
    esac
}

#######################################
# Debug logging
# Arguments:
#   $1 - Debug message
#######################################
debug_log() {
    if [[ "$DEBUG" == "true" ]]; then
        print_message "DEBUG: $1" "cyan"
    fi
}

#######################################
# Check if required dependencies are available
#######################################
check_dependencies() {
    local missing_deps=()

    if ! command -v curl &> /dev/null; then
        missing_deps+=("curl")
    fi

    if ! command -v node &> /dev/null; then
        missing_deps+=("node")
    fi

    if ! command -v jq &> /dev/null; then
        print_message "jq not found - JSON responses will not be formatted" "yellow"
    fi

    if [[ ! -f "$API_HELPER_SCRIPT" ]]; then
        missing_deps+=("api-helper.js (run from project root)")
    fi

    if [[ ${#missing_deps[@]} -gt 0 ]]; then
        print_message "Missing dependencies: ${missing_deps[*]}" "red"
        print_message "Please install missing dependencies and ensure you're running from the project root" "yellow"
        return 1
    fi

    debug_log "All dependencies available"
    return 0
}

#######################################
# Escape JSON using the API helper utility
# Arguments:
#   $1 - JSON string to escape
# Returns:
#   Escaped JSON string
#######################################
escape_json() {
    local json="$1"

    # Use the API helper to escape JSON properly
    local escaped
    escaped=$(node "$API_HELPER_SCRIPT" --escape "$json" 2>/dev/null | grep -A1 "Escaped for" | tail -n1 || echo "")

    if [[ -z "$escaped" ]]; then
        print_message "Failed to escape JSON: $json" "red"
        return 1
    fi

    echo "$escaped"
}

#######################################
# Create JSON using Node.js to avoid shell escaping issues
# Arguments:
#   $@ - Key-value pairs in format key=value
# Returns:
#   Properly formatted JSON string
#######################################
create_json() {
    local args=("$@")
    local json_pairs=()

    for arg in "${args[@]}"; do
        if [[ "$arg" == *"="* ]]; then
            local key="${arg%%=*}"
            local value="${arg#*=}"
            json_pairs+=("$key: $(printf '%q' "$value")")
        fi
    done

    # Join with commas and create JSON
    local joined
    joined=$(IFS=', '; echo "{${json_pairs[*]}}")

    # Use Node.js to create properly formatted JSON
    node -e "
        const obj = {};
        const pairs = process.argv.slice(1);
        pairs.forEach(pair => {
            const [key, ...valueParts] = pair.split('=');
            const value = valueParts.join('=');
            obj[key] = value;
        });
        console.log(JSON.stringify(obj));
    " "${args[@]}"
}

#######################################
# Make API request with proper error handling
# Arguments:
#   $1 - HTTP method (GET, POST, PATCH, DELETE)
#   $2 - API endpoint
#   $3 - JSON data (optional)
#   $4 - Additional curl options (optional)
#######################################
api_request() {
    local method="$1"
    local endpoint="$2"
    local json_data="${3:-}"
    local extra_options="${4:-}"

    debug_log "Making $method request to $endpoint"

    # Build curl command
    local curl_cmd=(
        "curl"
        "-s"  # Silent mode
        "-X" "$method"
        "-H" "Content-Type: application/json"
    )

    # Add authentication if token is available
    if [[ -n "$API_TOKEN" ]]; then
        curl_cmd+=("-H" "Authorization: Bearer $API_TOKEN")
        debug_log "Using authentication token"
    fi

    # Add JSON data if provided
    if [[ -n "$json_data" ]]; then
        local escaped_json
        escaped_json=$(escape_json "$json_data")
        curl_cmd+=("-d" "$escaped_json")
        debug_log "Request data: $json_data"
    fi

    # Add extra options
    if [[ -n "$extra_options" ]]; then
        curl_cmd+=($extra_options)
    fi

    # Add URL
    curl_cmd+=("$API_BASE_URL$endpoint")

    # Execute request
    debug_log "Executing: ${curl_cmd[*]}"
    local response
    local http_code

    response=$(mktemp)
    http_code=$("${curl_cmd[@]}" -w "%{http_code}" -o "$response" || echo "000")

    local response_body
    response_body=$(cat "$response")
    rm "$response"

    debug_log "HTTP Status: $http_code"
    debug_log "Response: $response_body"

    # Handle response
    if [[ "$http_code" -ge 200 && "$http_code" -lt 300 ]]; then
        print_message "Request successful ($http_code)" "green"
        if command -v jq &> /dev/null; then
            echo "$response_body" | jq .
        else
            echo "$response_body"
        fi
        return 0
    else
        print_message "Request failed ($http_code)" "red"
        if command -v jq &> /dev/null; then
            echo "$response_body" | jq . || echo "$response_body"
        else
            echo "$response_body"
        fi
        return 1
    fi
}

#######################################
# Save authentication token
# Arguments:
#   $1 - Token to save
#######################################
save_token() {
    local token="$1"
    API_TOKEN="$token"
    echo "$token" > "$TOKEN_FILE"
    debug_log "Token saved"
}

#######################################
# Load saved authentication token
#######################################
load_token() {
    if [[ -f "$TOKEN_FILE" ]]; then
        API_TOKEN=$(cat "$TOKEN_FILE")
        debug_log "Token loaded from file"
    elif [[ -n "${TOKEN:-}" ]]; then
        API_TOKEN="$TOKEN"
        debug_log "Token loaded from environment"
    fi
}

#######################################
# Clean up temporary files
#######################################
cleanup() {
    if [[ -f "$TOKEN_FILE" ]]; then
        rm "$TOKEN_FILE"
    fi
}

# Set up cleanup on exit
trap cleanup EXIT

#######################################
# Authentication Functions
#######################################

#######################################
# Login to the API
# Arguments:
#   $1 - Email address
#   $2 - Password
#######################################
api_login() {
    local email="$1"
    local password="$2"

    print_message "Logging in as $email..." "blue"

    local json_data
    json_data=$(create_json "email=$email" "password=$password")

    local response
    if response=$(api_request "POST" "/auth/login" "$json_data"); then
        # Extract token from response
        local token
        if command -v jq &> /dev/null; then
            token=$(echo "$response" | jq -r '.accessToken // empty')
        else
            # Fallback parsing without jq
            token=$(echo "$response" | grep -o '"accessToken":"[^"]*"' | cut -d'"' -f4 || echo "")
        fi

        if [[ -n "$token" ]]; then
            save_token "$token"
            print_message "Login successful! Token saved." "green"
            return 0
        else
            print_message "Login successful but no token found in response" "yellow"
            return 1
        fi
    else
        print_message "Login failed" "red"
        return 1
    fi
}

#######################################
# Register a new user
# Arguments:
#   $1 - Email address
#   $2 - Password
#   $3 - Username
#   $4 - First name
#   $5 - Last name
#######################################
api_register() {
    local email="$1"
    local password="$2"
    local username="$3"
    local first_name="$4"
    local last_name="$5"

    print_message "Registering new user: $email" "blue"

    local json_data
    json_data=$(create_json "email=$email" "password=$password" "username=$username" "firstName=$first_name" "lastName=$last_name")

    if api_request "POST" "/auth/register" "$json_data"; then
        print_message "Registration successful!" "green"
        return 0
    else
        print_message "Registration failed" "red"
        return 1
    fi
}

#######################################
# Logout (invalidate token)
#######################################
api_logout() {
    print_message "Logging out..." "blue"

    if api_request "POST" "/auth/logout"; then
        API_TOKEN=""
        if [[ -f "$TOKEN_FILE" ]]; then
            rm "$TOKEN_FILE"
        fi
        print_message "Logout successful!" "green"
        return 0
    else
        print_message "Logout failed (but clearing local token)" "yellow"
        API_TOKEN=""
        if [[ -f "$TOKEN_FILE" ]]; then
            rm "$TOKEN_FILE"
        fi
        return 1
    fi
}

#######################################
# Project Management Functions
#######################################

#######################################
# List all projects
#######################################
api_list_projects() {
    print_message "Fetching projects..." "blue"
    api_request "GET" "/projects"
}

#######################################
# Create a new project
# Arguments:
#   $1 - Project name
#   $2 - Project description (optional)
#   $3 - Project colour (optional, default: #3b82f6)
#######################################
api_create_project() {
    local name="$1"
    local description="${2:-}"
    local colour="${3:-#3b82f6}"

    print_message "Creating project: $name" "blue"

    local json_data
    if [[ -n "$description" ]]; then
        json_data=$(create_json "name=$name" "description=$description" "color=$colour")
    else
        json_data=$(create_json "name=$name" "color=$colour")
    fi

    api_request "POST" "/projects" "$json_data"
}

#######################################
# Update a project
# Arguments:
#   $1 - Project ID
#   $2 - New name (optional)
#   $3 - New description (optional)
#   $4 - New colour (optional)
#######################################
api_update_project() {
    local project_id="$1"
    local name="${2:-}"
    local description="${3:-}"
    local colour="${4:-}"

    print_message "Updating project: $project_id" "blue"

    local args=()
    [[ -n "$name" ]] && args+=("name=$name")
    [[ -n "$description" ]] && args+=("description=$description")
    [[ -n "$colour" ]] && args+=("color=$colour")

    if [[ ${#args[@]} -eq 0 ]]; then
        print_message "No update parameters provided" "yellow"
        return 1
    fi

    local json_data
    json_data=$(create_json "${args[@]}")

    api_request "PATCH" "/projects/$project_id" "$json_data"
}

#######################################
# Delete a project
# Arguments:
#   $1 - Project ID
#######################################
api_delete_project() {
    local project_id="$1"

    print_message "Deleting project: $project_id" "blue"
    api_request "DELETE" "/projects/$project_id"
}

#######################################
# Task Management Functions
#######################################

#######################################
# List tasks for a project
# Arguments:
#   $1 - Project ID
#######################################
api_list_tasks() {
    local project_id="$1"

    print_message "Fetching tasks for project: $project_id" "blue"
    api_request "GET" "/projects/$project_id/tasks"
}

#######################################
# Create a new task
# Arguments:
#   $1 - Project ID
#   $2 - Task title
#   $3 - Task description (optional)
#   $4 - Priority (optional: LOW, MEDIUM, HIGH)
#   $5 - Due date (optional, ISO format)
#######################################
api_create_task() {
    local project_id="$1"
    local title="$2"
    local description="${3:-}"
    local priority="${4:-MEDIUM}"
    local due_date="${5:-}"

    print_message "Creating task: $title" "blue"

    local args=("title=$title" "priority=$priority")
    [[ -n "$description" ]] && args+=("description=$description")
    [[ -n "$due_date" ]] && args+=("dueDate=$due_date")

    local json_data
    json_data=$(create_json "${args[@]}")

    api_request "POST" "/projects/$project_id/tasks" "$json_data"
}

#######################################
# Update a task
# Arguments:
#   $1 - Task ID
#   $2 - New title (optional)
#   $3 - New description (optional)
#   $4 - New status (optional: TODO, IN_PROGRESS, REVIEW, DONE)
#   $5 - New priority (optional: LOW, MEDIUM, HIGH)
#######################################
api_update_task() {
    local task_id="$1"
    local title="${2:-}"
    local description="${3:-}"
    local status="${4:-}"
    local priority="${5:-}"

    print_message "Updating task: $task_id" "blue"

    local args=()
    [[ -n "$title" ]] && args+=("title=$title")
    [[ -n "$description" ]] && args+=("description=$description")
    [[ -n "$status" ]] && args+=("status=$status")
    [[ -n "$priority" ]] && args+=("priority=$priority")

    if [[ ${#args[@]} -eq 0 ]]; then
        print_message "No update parameters provided" "yellow"
        return 1
    fi

    local json_data
    json_data=$(create_json "${args[@]}")

    api_request "PATCH" "/tasks/$task_id" "$json_data"
}

#######################################
# User Management Functions
#######################################

#######################################
# Get current user profile
#######################################
api_get_profile() {
    print_message "Fetching user profile..." "blue"
    api_request "GET" "/users/me"
}

#######################################
# Update user profile
# Arguments:
#   $1 - First name (optional)
#   $2 - Last name (optional)
#   $3 - Username (optional)
#######################################
api_update_profile() {
    local first_name="${1:-}"
    local last_name="${2:-}"
    local username="${3:-}"

    print_message "Updating user profile..." "blue"

    local args=()
    [[ -n "$first_name" ]] && args+=("firstName=$first_name")
    [[ -n "$last_name" ]] && args+=("lastName=$last_name")
    [[ -n "$username" ]] && args+=("username=$username")

    if [[ ${#args[@]} -eq 0 ]]; then
        print_message "No update parameters provided" "yellow"
        return 1
    fi

    local json_data
    json_data=$(create_json "${args[@]}")

    api_request "PATCH" "/users/me" "$json_data"
}

#######################################
# Utility Functions
#######################################

#######################################
# Test API connection
#######################################
api_health_check() {
    print_message "Checking API health..." "blue"
    api_request "GET" "/health"
}

#######################################
# Session Management Functions
#######################################

#######################################
# Save current authentication session
# Arguments:
#   $1 - Session identifier (optional, defaults to email)
#######################################
api_session_save() {
    local session_id="${1:-${API_SESSION_ID:-default}}"

    if [[ -z "$API_TOKEN" ]]; then
        print_message "No active session to save. Please login first." "red"
        return 1
    fi

    print_message "Saving session: $session_id..." "blue"

    # Use Node.js token manager to save session
    local result
    result=$(node scripts/token-manager.js save "$session_id" "$API_TOKEN" 2>/dev/null)

    if [[ $? -eq 0 ]]; then
        print_message "Session saved successfully!" "green"
        export API_SESSION_ID="$session_id"
        return 0
    else
        print_message "Failed to save session" "red"
        return 1
    fi
}

#######################################
# Load a saved authentication session
# Arguments:
#   $1 - Session identifier
#######################################
api_session_load() {
    local session_id="${1:-${API_SESSION_ID:-default}}"

    print_message "Loading session: $session_id..." "blue"

    # Use Node.js token manager to load session
    local result
    result=$(node scripts/token-manager.js load "$session_id" 2>/dev/null)

    if [[ $? -eq 0 ]] && [[ -n "$result" ]]; then
        API_TOKEN="$result"
        export API_SESSION_ID="$session_id"
        save_token "$API_TOKEN"
        print_message "Session loaded successfully!" "green"
        debug_log "Token loaded from session: $session_id"
        return 0
    else
        print_message "Failed to load session or session not found" "yellow"
        return 1
    fi
}

#######################################
# List all saved sessions
#######################################
api_session_list() {
    print_message "Listing saved sessions..." "blue"

    local result
    result=$(node scripts/token-manager.js list 2>/dev/null)

    if [[ $? -eq 0 ]]; then
        echo "$result"
    else
        print_message "Failed to list sessions" "red"
    fi
}

#######################################
# Clear a specific saved session
# Arguments:
#   $1 - Session identifier
#######################################
api_session_clear() {
    local session_id="${1:-${API_SESSION_ID:-default}}"

    print_message "Clearing session: $session_id..." "blue"

    local result
    result=$(node scripts/token-manager.js clear "$session_id" 2>/dev/null)

    if [[ $? -eq 0 ]]; then
        print_message "Session cleared successfully!" "green"

        # If this was the current session, clear local token too
        if [[ "$session_id" == "${API_SESSION_ID:-default}" ]]; then
            API_TOKEN=""
            unset API_SESSION_ID
            if [[ -f "$TOKEN_FILE" ]]; then
                rm "$TOKEN_FILE"
            fi
        fi

        return 0
    else
        print_message "Failed to clear session" "red"
        return 1
    fi
}

#######################################
# Clear all saved sessions
#######################################
api_session_clear_all() {
    print_message "Clearing all saved sessions..." "yellow"
    print_message "This will remove all cached authentication tokens." "yellow"

    # Simple confirmation
    echo -n "Are you sure? (y/N): "
    read -r confirm

    if [[ "$confirm" =~ ^[Yy]$ ]]; then
        local result
        result=$(node scripts/token-manager.js clear-all 2>/dev/null)

        if [[ $? -eq 0 ]]; then
            print_message "All sessions cleared successfully!" "green"

            # Clear local session data
            API_TOKEN=""
            unset API_SESSION_ID
            if [[ -f "$TOKEN_FILE" ]]; then
                rm "$TOKEN_FILE"
            fi

            return 0
        else
            print_message "Failed to clear sessions" "red"
            return 1
        fi
    else
        print_message "Operation cancelled" "blue"
        return 1
    fi
}

#######################################
# Quick login with session restoration
# Arguments:
#   $1 - Email address
#   $2 - Password (optional if session exists)
#######################################
api_quick_login() {
    local email="$1"
    local password="$2"

    if [[ -z "$email" ]]; then
        print_message "Email address is required" "red"
        print_message "Usage: api_quick_login <email> [password]" "blue"
        return 1
    fi

    # Try to restore existing session first
    print_message "Checking for existing session..." "blue"
    if api_session_load "$email"; then
        print_message "Restored existing session for $email" "green"
        return 0
    fi

    # No existing session, perform fresh login
    if [[ -z "$password" ]]; then
        print_message "No cached session found. Password required for fresh login." "yellow"
        print_message "Usage: api_quick_login <email> <password>" "blue"
        return 1
    fi

    print_message "Performing fresh login for $email..." "blue"
    if api_login "$email" "$password"; then
        # Auto-save the session
        api_session_save "$email"
        return 0
    else
        return 1
    fi
}

#######################################
# Show session status
#######################################
api_session_status() {
    print_message "Current Session Status" "cyan"
    echo

    if [[ -n "$API_TOKEN" ]]; then
        print_message "✅ Active session" "green"
        if [[ -n "$API_SESSION_ID" ]]; then
            print_message "Session ID: $API_SESSION_ID" "blue"
        fi

        # Try to get current user info
        local user_info
        user_info=$(api_request "GET" "/users/me" 2>/dev/null)
        if [[ $? -eq 0 ]] && command -v jq &> /dev/null; then
            local email
            email=$(echo "$user_info" | jq -r '.email // "unknown"')
            print_message "Logged in as: $email" "blue"
        fi
    else
        print_message "❌ No active session" "yellow"
        print_message "Use 'api_login' or 'api_quick_login' to authenticate" "blue"
    fi

    echo
    print_message "Saved Sessions:" "yellow"
    api_session_list
}

#######################################
# Show available functions
#######################################
api_help() {
    echo
    print_message "Task Management API Testing Helper" "cyan"
    echo
    echo "Available functions:"
    echo
    echo "Authentication:"
    echo "  api_login <email> <password>              - Login and save token"
    echo "  api_register <email> <password> <username> <first_name> <last_name>"
    echo "  api_logout                                 - Logout and clear token"
    echo "  api_quick_login <email> [password]        - Login with session restore"
    echo
    echo "Session Management:"
    echo "  api_session_save [session_id]             - Save current session"
    echo "  api_session_load <session_id>             - Load saved session"
    echo "  api_session_list                          - List all saved sessions"
    echo "  api_session_clear <session_id>            - Clear specific session"
    echo "  api_session_clear_all                     - Clear all sessions"
    echo "  api_session_status                        - Show session status"
    echo
    echo "Projects:"
    echo "  api_list_projects                          - List all projects"
    echo "  api_create_project <name> [description] [colour]"
    echo "  api_update_project <id> [name] [description] [colour]"
    echo "  api_delete_project <id>                    - Delete project"
    echo
    echo "Tasks:"
    echo "  api_list_tasks <project_id>               - List project tasks"
    echo "  api_create_task <project_id> <title> [description] [priority] [due_date]"
    echo "  api_update_task <task_id> [title] [description] [status] [priority]"
    echo
    echo "User Profile:"
    echo "  api_get_profile                           - Get current user info"
    echo "  api_update_profile [first_name] [last_name] [username]"
    echo
    echo "Utilities:"
    echo "  api_health_check                          - Test API connection"
    echo "  api_help                                  - Show this help"
    echo
    echo "Environment Variables:"
    echo "  API_BASE_URL                              - Override API URL (default: http://localhost:3000/api)"
    echo "  DEBUG=true                                - Enable debug output"
    echo "  TOKEN                                     - Pre-set authentication token"
    echo
    echo "Session Management Variables:"
    echo "  API_SESSION_ID                            - Current session identifier"
    echo "  TASK_API_ENABLE_TOKEN_PERSISTENCE         - Enable token persistence (default: true in dev)"
    echo
    echo "Examples:"
    echo "  # Quick authentication with session restore"
    echo "  api_quick_login 'admin@taskmanager.com' 'SecurePassword123!'"
    echo
    echo "  # Traditional workflow"
    echo "  api_login 'admin@taskmanager.com' 'SecurePassword123!'"
    echo "  api_session_save 'admin-session'"
    echo
    echo "  # Session management"
    echo "  api_session_list                          # List saved sessions"
    echo "  api_session_load 'admin-session'          # Restore session"
    echo "  api_session_status                        # Check current status"
    echo
    echo "  # Project and task operations"
    echo "  api_create_project 'My Project' 'A test project with special chars!'"
    echo "  api_create_task \"\$project_id\" 'Important Task!' 'Fix the login issue' 'HIGH'"
    echo
}

#######################################
# Main initialization
#######################################
main() {
    # Check dependencies
    if ! check_dependencies; then
        return 1
    fi

    # Load any existing token
    load_token

    # Show help if run directly (not sourced)
    if [[ "${BASH_SOURCE[0]}" == "${0}" ]]; then
        api_help
        echo
        print_message "This script is designed to be sourced, not executed directly." "yellow"
        print_message "Usage: source scripts/test-api.sh" "blue"
        print_message "Then use the api_* functions for testing" "blue"
    else
        print_message "Task Management API testing functions loaded" "green"
        print_message "Use 'api_help' to see available functions" "blue"

        if [[ -n "$API_TOKEN" ]]; then
            print_message "Authentication token loaded" "green"
        else
            print_message "No authentication token - use api_login first" "yellow"
        fi
    fi
}

# Initialize when sourced
main "$@"