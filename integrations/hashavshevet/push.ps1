# Local connector, step 2: runs the read-only export (export.ps1) and pushes the three files to the cloud app over HTTPS.
# The token is read from the AO_UPLOAD_TOKEN environment variable on this computer and is never written to a file.
# The connection to Hashavshevet is the same Windows identity as in export.ps1; nothing is stored.
param(
    [Parameter(Mandatory = $true)][string]$ConnectionString,
    [Parameter(Mandatory = $true)][string]$Url
)
$ErrorActionPreference = "Stop"

$token = $env:AO_UPLOAD_TOKEN
if (-not $token -or $token.Length -lt 32) { throw "AO_UPLOAD_TOKEN is not set on this computer (at least 32 characters)." }
if ($Url -notmatch "^https://") { throw "The upload address must start with https://." }

$tmp = Join-Path $env:TEMP ("ao-export-" + [guid]::NewGuid().ToString("N"))
try {
    & (Join-Path $PSScriptRoot "export.ps1") -ConnectionString $ConnectionString -OutDir $tmp

    # The files are already JSON; they are joined as they are, without being parsed and written again.
    $utf8 = New-Object System.Text.UTF8Encoding $false
    $catalog = [IO.File]::ReadAllText((Join-Path $tmp "catalog.json"), $utf8)
    $customers = [IO.File]::ReadAllText((Join-Path $tmp "customers.json"), $utf8)
    $prices = [IO.File]::ReadAllText((Join-Path $tmp "last_prices.json"), $utf8)
    $body = '{"catalog":' + $catalog + ',"customers":' + $customers + ',"last_prices":' + $prices + '}'

    $response = Invoke-RestMethod -Uri $Url -Method Post -Headers @{ Authorization = "Bearer $token" } `
        -Body ([Text.Encoding]::UTF8.GetBytes($body)) -ContentType "application/json; charset=utf-8" -TimeoutSec 300
    $response | ConvertTo-Json -Depth 5
} finally {
    Remove-Item -Recurse -Force $tmp -ErrorAction SilentlyContinue
}
