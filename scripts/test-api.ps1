# Task Management API Testing Helper (PowerShell)
#
# This script provides convenient functions for testing the Task Management API
# with proper JSON escaping and authentication handling on Windows systems.
#
# Features:
# - Automatic JSON escaping for special characters (PowerShell-specific)
# - Token management and refresh
# - Pre-built common API operations
# - Error handling and helpful output
# - Windows PowerShell compatibility
#
# Usage:
#   . .\scripts\test-api.ps1
#   Api-Login "admin@taskmanager.com" "SecurePassword123!"
#   Api-CreateProject "My Project" "A test project"
#   Api-ListProjects

[CmdletBinding()]
param()

# Configuration
$ApiBaseUrl = if ($env:API_BASE_URL) { $env:API_BASE_URL } else { "http://localhost:3000/api" }
$ApiHelperScript = Join-Path (Split-Path $MyInvocation.MyCommand.Path) "api-helper.js"
$TokenFile = "$env:TEMP\taskapi_token_$PID.txt"
$DebugMode = [bool]($env:DEBUG -eq "true")

# Global token variable
$script:ApiToken = ""

#######################################
# Utility Functions
#######################################

function Write-ColorMessage {
    param(
        [string]$Message,
        [string]$Level = "Info"
    )

    $colors = @{
        "Error" = "Red"
        "Success" = "Green"
        "Warning" = "Yellow"
        "Info" = "Cyan"
        "Debug" = "Magenta"
    }

    $symbols = @{
        "Error" = "❌"
        "Success" = "✅"
        "Warning" = "⚠️ "
        "Info" = "ℹ️ "
        "Debug" = "🔧"
    }

    $color = if ($colors[$Level]) { $colors[$Level] } else { "White" }
    $symbol = if ($symbols[$Level]) { $symbols[$Level] } else { "   " }

    Write-Host "$symbol $Message" -ForegroundColor $color
}

function Write-DebugMessage {
    param([string]$Message)

    if ($DebugMode) {
        Write-ColorMessage "DEBUG: $Message" "Debug"
    }
}

function Test-Dependencies {
    $missingDeps = @()

    # Check for curl
    try {
        $null = Get-Command curl -ErrorAction Stop
    }
    catch {
        $missingDeps += "curl"
    }

    # Check for node
    try {
        $null = Get-Command node -ErrorAction Stop
    }
    catch {
        $missingDeps += "node"
    }

    # Check for api-helper.js
    if (-not (Test-Path $ApiHelperScript)) {
        $missingDeps += "api-helper.js (ensure you're running from project root)"
    }

    if ($missingDeps.Count -gt 0) {
        Write-ColorMessage "Missing dependencies: $($missingDeps -join ', ')" "Error"
        Write-ColorMessage "Please install missing dependencies and ensure you're running from the project root" "Warning"
        return $false
    }

    Write-DebugMessage "All dependencies available"
    return $true
}

function ConvertTo-EscapedJson {
    param([string]$JsonString)

    try {
        # Use the API helper to escape JSON properly
        $result = & node $ApiHelperScript --escape $JsonString 2>$null | Where-Object { $_ -match "Escaped for.*:" }

        if ($result) {
            # Extract the escaped JSON from the output
            $lines = & node $ApiHelperScript --escape $JsonString 2>$null
            $escapedLine = $lines | Where-Object { $_ -notmatch "🔧|✅|Original JSON:|Escaped for|You can now use" -and $_.Trim() -ne "" } | Select-Object -Last 1

            if ($escapedLine) {
                return $escapedLine.Trim()
            }
        }

        Write-ColorMessage "Failed to escape JSON: $JsonString" "Error"
        return $null
    }
    catch {
        Write-ColorMessage "Error escaping JSON: $($_.Exception.Message)" "Error"
        return $null
    }
}

function New-JsonFromHashtable {
    param([hashtable]$Data)

    # Convert hashtable to JSON using PowerShell's built-in converter
    return $Data | ConvertTo-Json -Compress
}

function Invoke-ApiRequest {
    param(
        [string]$Method,
        [string]$Endpoint,
        [string]$JsonData = $null,
        [string[]]$ExtraOptions = @()
    )

    Write-DebugMessage "Making $Method request to $Endpoint"

    # Build curl command arguments
    $curlArgs = @(
        "-s"  # Silent mode
        "-X", $Method
        "-H", "Content-Type: application/json"
    )

    # Add authentication if token is available
    if ($script:ApiToken) {
        $curlArgs += "-H", "Authorization: Bearer $script:ApiToken"
        Write-DebugMessage "Using authentication token"
    }

    # Add JSON data if provided
    if ($JsonData) {
        $escapedJson = ConvertTo-EscapedJson $JsonData
        if (-not $escapedJson) {
            return $false
        }
        $curlArgs += "-d", $escapedJson
        Write-DebugMessage "Request data: $JsonData"
    }

    # Add extra options
    $curlArgs += $ExtraOptions

    # Add URL
    $url = "$ApiBaseUrl$Endpoint"
    $curlArgs += $url

    # Execute request
    Write-DebugMessage "Executing: curl $($curlArgs -join ' ')"

    try {
        # Create temporary file for response
        $responseFile = New-TemporaryFile
        $curlArgs += "-o", $responseFile.FullName, "-w", "%{http_code}"

        # Execute curl and capture HTTP status code
        $httpCode = & curl @curlArgs

        # Read response body
        $responseBody = Get-Content $responseFile.FullName -Raw -ErrorAction SilentlyContinue
        Remove-Item $responseFile -Force -ErrorAction SilentlyContinue

        Write-DebugMessage "HTTP Status: $httpCode"
        Write-DebugMessage "Response: $responseBody"

        # Handle response
        if ([int]$httpCode -ge 200 -and [int]$httpCode -lt 300) {
            Write-ColorMessage "Request successful ($httpCode)" "Success"

            # Try to format JSON response
            try {
                $jsonObj = $responseBody | ConvertFrom-Json
                return $jsonObj | ConvertTo-Json -Depth 10
            }
            catch {
                return $responseBody
            }
        }
        else {
            Write-ColorMessage "Request failed ($httpCode)" "Error"

            # Try to format JSON error response
            try {
                $jsonObj = $responseBody | ConvertFrom-Json
                Write-Host ($jsonObj | ConvertTo-Json -Depth 10)
            }
            catch {
                Write-Host $responseBody
            }
            return $false
        }
    }
    catch {
        Write-ColorMessage "Request error: $($_.Exception.Message)" "Error"
        return $false
    }
}

function Save-ApiToken {
    param([string]$Token)

    $script:ApiToken = $Token
    Set-Content -Path $TokenFile -Value $Token -Force
    Write-DebugMessage "Token saved"
}

function Get-SavedApiToken {
    # Try to load from file first
    if (Test-Path $TokenFile) {
        $script:ApiToken = Get-Content $TokenFile -Raw
        Write-DebugMessage "Token loaded from file"
    }
    # Fall back to environment variable
    elseif ($env:TOKEN) {
        $script:ApiToken = $env:TOKEN
        Write-DebugMessage "Token loaded from environment"
    }
}

function Clear-SavedToken {
    $script:ApiToken = ""
    if (Test-Path $TokenFile) {
        Remove-Item $TokenFile -Force
    }
}

#######################################
# Authentication Functions
#######################################

function Api-Login {
    param(
        [Parameter(Mandatory=$true)]
        [string]$Email,

        [Parameter(Mandatory=$true)]
        [string]$Password
    )

    Write-ColorMessage "Logging in as $Email..." "Info"

    $loginData = @{
        email = $Email
        password = $Password
    }

    $jsonData = New-JsonFromHashtable $loginData
    $response = Invoke-ApiRequest "POST" "/auth/login" $jsonData

    if ($response) {
        try {
            $responseObj = $response | ConvertFrom-Json
            $token = $responseObj.accessToken

            if ($token) {
                Save-ApiToken $token
                Write-ColorMessage "Login successful! Token saved." "Success"
                return $true
            }
            else {
                Write-ColorMessage "Login successful but no token found in response" "Warning"
                return $false
            }
        }
        catch {
            Write-ColorMessage "Error parsing login response: $($_.Exception.Message)" "Error"
            return $false
        }
    }
    else {
        Write-ColorMessage "Login failed" "Error"
        return $false
    }
}

function Api-Register {
    param(
        [Parameter(Mandatory=$true)]
        [string]$Email,

        [Parameter(Mandatory=$true)]
        [string]$Password,

        [Parameter(Mandatory=$true)]
        [string]$Username,

        [Parameter(Mandatory=$true)]
        [string]$FirstName,

        [Parameter(Mandatory=$true)]
        [string]$LastName
    )

    Write-ColorMessage "Registering new user: $Email" "Info"

    $registerData = @{
        email = $Email
        password = $Password
        username = $Username
        firstName = $FirstName
        lastName = $LastName
    }

    $jsonData = New-JsonFromHashtable $registerData
    $result = Invoke-ApiRequest "POST" "/auth/register" $jsonData

    if ($result) {
        Write-ColorMessage "Registration successful!" "Success"
        return $true
    }
    else {
        Write-ColorMessage "Registration failed" "Error"
        return $false
    }
}

function Api-Logout {
    Write-ColorMessage "Logging out..." "Info"

    $result = Invoke-ApiRequest "POST" "/auth/logout"

    if ($result) {
        Clear-SavedToken
        Write-ColorMessage "Logout successful!" "Success"
        return $true
    }
    else {
        Write-ColorMessage "Logout failed (but clearing local token)" "Warning"
        Clear-SavedToken
        return $false
    }
}

#######################################
# Project Management Functions
#######################################

function Api-ListProjects {
    Write-ColorMessage "Fetching projects..." "Info"
    $result = Invoke-ApiRequest "GET" "/projects"
    if ($result) { Write-Host $result }
}

function Api-CreateProject {
    param(
        [Parameter(Mandatory=$true)]
        [string]$Name,

        [string]$Description = "",

        [string]$Color = "#3b82f6"
    )

    Write-ColorMessage "Creating project: $Name" "Info"

    $projectData = @{
        name = $Name
        color = $Color
    }

    if ($Description) {
        $projectData.description = $Description
    }

    $jsonData = New-JsonFromHashtable $projectData
    $result = Invoke-ApiRequest "POST" "/projects" $jsonData
    if ($result) { Write-Host $result }
}

function Api-UpdateProject {
    param(
        [Parameter(Mandatory=$true)]
        [string]$ProjectId,

        [string]$Name,
        [string]$Description,
        [string]$Color
    )

    Write-ColorMessage "Updating project: $ProjectId" "Info"

    $updateData = @{}
    if ($Name) { $updateData.name = $Name }
    if ($Description) { $updateData.description = $Description }
    if ($Color) { $updateData.color = $Color }

    if ($updateData.Count -eq 0) {
        Write-ColorMessage "No update parameters provided" "Warning"
        return $false
    }

    $jsonData = New-JsonFromHashtable $updateData
    $result = Invoke-ApiRequest "PATCH" "/projects/$ProjectId" $jsonData
    if ($result) { Write-Host $result }
}

function Api-DeleteProject {
    param(
        [Parameter(Mandatory=$true)]
        [string]$ProjectId
    )

    Write-ColorMessage "Deleting project: $ProjectId" "Info"
    $result = Invoke-ApiRequest "DELETE" "/projects/$ProjectId"
    if ($result) { Write-Host $result }
}

#######################################
# Task Management Functions
#######################################

function Api-ListTasks {
    param(
        [Parameter(Mandatory=$true)]
        [string]$ProjectId
    )

    Write-ColorMessage "Fetching tasks for project: $ProjectId" "Info"
    $result = Invoke-ApiRequest "GET" "/projects/$ProjectId/tasks"
    if ($result) { Write-Host $result }
}

function Api-CreateTask {
    param(
        [Parameter(Mandatory=$true)]
        [string]$ProjectId,

        [Parameter(Mandatory=$true)]
        [string]$Title,

        [string]$Description = "",
        [ValidateSet("LOW", "MEDIUM", "HIGH")]
        [string]$Priority = "MEDIUM",
        [string]$DueDate
    )

    Write-ColorMessage "Creating task: $Title" "Info"

    $taskData = @{
        title = $Title
        priority = $Priority
    }

    if ($Description) { $taskData.description = $Description }
    if ($DueDate) { $taskData.dueDate = $DueDate }

    $jsonData = New-JsonFromHashtable $taskData
    $result = Invoke-ApiRequest "POST" "/projects/$ProjectId/tasks" $jsonData
    if ($result) { Write-Host $result }
}

function Api-UpdateTask {
    param(
        [Parameter(Mandatory=$true)]
        [string]$TaskId,

        [string]$Title,
        [string]$Description,
        [ValidateSet("TODO", "IN_PROGRESS", "REVIEW", "DONE")]
        [string]$Status,
        [ValidateSet("LOW", "MEDIUM", "HIGH")]
        [string]$Priority
    )

    Write-ColorMessage "Updating task: $TaskId" "Info"

    $updateData = @{}
    if ($Title) { $updateData.title = $Title }
    if ($Description) { $updateData.description = $Description }
    if ($Status) { $updateData.status = $Status }
    if ($Priority) { $updateData.priority = $Priority }

    if ($updateData.Count -eq 0) {
        Write-ColorMessage "No update parameters provided" "Warning"
        return $false
    }

    $jsonData = New-JsonFromHashtable $updateData
    $result = Invoke-ApiRequest "PATCH" "/tasks/$TaskId" $jsonData
    if ($result) { Write-Host $result }
}

#######################################
# User Management Functions
#######################################

function Api-GetProfile {
    Write-ColorMessage "Fetching user profile..." "Info"
    $result = Invoke-ApiRequest "GET" "/users/me"
    if ($result) { Write-Host $result }
}

function Api-UpdateProfile {
    param(
        [string]$FirstName,
        [string]$LastName,
        [string]$Username
    )

    Write-ColorMessage "Updating user profile..." "Info"

    $updateData = @{}
    if ($FirstName) { $updateData.firstName = $FirstName }
    if ($LastName) { $updateData.lastName = $LastName }
    if ($Username) { $updateData.username = $Username }

    if ($updateData.Count -eq 0) {
        Write-ColorMessage "No update parameters provided" "Warning"
        return $false
    }

    $jsonData = New-JsonFromHashtable $updateData
    $result = Invoke-ApiRequest "PATCH" "/users/me" $jsonData
    if ($result) { Write-Host $result }
}

#######################################
# Utility Functions
#######################################

function Api-HealthCheck {
    Write-ColorMessage "Checking API health..." "Info"
    $result = Invoke-ApiRequest "GET" "/health"
    if ($result) { Write-Host $result }
}

function Api-Help {
    Write-Host ""
    Write-ColorMessage "Task Management API Testing Helper (PowerShell)" "Info"
    Write-Host ""
    Write-Host "Available functions:" -ForegroundColor White
    Write-Host ""
    Write-Host "Authentication:" -ForegroundColor Yellow
    Write-Host "  Api-Login <email> <password>                    - Login and save token"
    Write-Host "  Api-Register <email> <password> <username> <first_name> <last_name>"
    Write-Host "  Api-Logout                                      - Logout and clear token"
    Write-Host ""
    Write-Host "Projects:" -ForegroundColor Yellow
    Write-Host "  Api-ListProjects                                - List all projects"
    Write-Host "  Api-CreateProject <name> [description] [color]"
    Write-Host "  Api-UpdateProject <id> [name] [description] [color]"
    Write-Host "  Api-DeleteProject <id>                          - Delete project"
    Write-Host ""
    Write-Host "Tasks:" -ForegroundColor Yellow
    Write-Host "  Api-ListTasks <project_id>                      - List project tasks"
    Write-Host "  Api-CreateTask <project_id> <title> [description] [priority] [due_date]"
    Write-Host "  Api-UpdateTask <task_id> [title] [description] [status] [priority]"
    Write-Host ""
    Write-Host "User Profile:" -ForegroundColor Yellow
    Write-Host "  Api-GetProfile                                  - Get current user info"
    Write-Host "  Api-UpdateProfile [first_name] [last_name] [username]"
    Write-Host ""
    Write-Host "Utilities:" -ForegroundColor Yellow
    Write-Host "  Api-HealthCheck                                 - Test API connection"
    Write-Host "  Api-Help                                        - Show this help"
    Write-Host ""
    Write-Host "Environment Variables:" -ForegroundColor Yellow
    Write-Host "  `$env:API_BASE_URL                              - Override API URL"
    Write-Host "  `$env:DEBUG = `"true`"                          - Enable debug output"
    Write-Host "  `$env:TOKEN                                     - Pre-set authentication token"
    Write-Host ""
    Write-Host "Examples:" -ForegroundColor Green
    Write-Host "  Api-Login 'admin@taskmanager.com' 'SecurePassword123!'"
    Write-Host "  Api-CreateProject 'My Project' 'A test project with special chars!'"
    Write-Host "  `$projectId = 'your-project-id'"
    Write-Host "  Api-CreateTask `$projectId 'Important Task!' 'Fix the login issue' 'HIGH'"
    Write-Host ""
}

#######################################
# Main initialization
#######################################

function Initialize-ApiHelper {
    # Check dependencies
    if (-not (Test-Dependencies)) {
        return $false
    }

    # Load any existing token
    Get-SavedApiToken

    Write-ColorMessage "Task Management API testing functions loaded (PowerShell)" "Success"
    Write-ColorMessage "Use 'Api-Help' to see available functions" "Info"

    if ($script:ApiToken) {
        Write-ColorMessage "Authentication token loaded" "Success"
    }
    else {
        Write-ColorMessage "No authentication token - use Api-Login first" "Warning"
    }

    return $true
}

# Register cleanup on exit
Register-EngineEvent PowerShell.Exiting -Action {
    if (Test-Path $TokenFile) {
        Remove-Item $TokenFile -Force -ErrorAction SilentlyContinue
    }
} | Out-Null

# Initialize when dot-sourced
if ($MyInvocation.InvocationName -eq '.') {
    Initialize-ApiHelper | Out-Null
}
else {
    # Show help when run directly
    Write-ColorMessage "PowerShell API Helper for Task Management API" "Info"
    Write-Host ""
    Write-ColorMessage "This script is designed to be dot-sourced, not executed directly." "Warning"
    Write-ColorMessage "Usage: . .\scripts\test-api.ps1" "Info"
    Write-ColorMessage "Then use the Api-* functions for testing" "Info"
    Write-Host ""
    Api-Help
}

# Export functions for module-like behaviour
Export-ModuleMember -Function Api-*