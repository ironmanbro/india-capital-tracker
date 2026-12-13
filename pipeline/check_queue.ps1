# Run every 15 minutes by Windows Task Scheduler. Uses no Claude tokens unless a request is waiting.
# Needs, once: claude mcp add --scope user --transport http supabase <the url in $mcpUrl>, then sign in through /mcp.
# Keep this file and BRIEF_PROMPT.md together in one folder. -CheckOnly only prints the count.
param([switch]$CheckOnly)
$ErrorActionPreference = "Stop"
$base = "https://urpphqybqmxlwhjghsmf.supabase.co"
$key = "sb_publishable_zSo8W_FfT_fZEcfMWoumOw_Yv9mmVWB"   # the site's public key
$mcpUrl = "https://mcp.supabase.com/mcp?project_ref=urpphqybqmxlwhjghsmf"
$log = Join-Path $PSScriptRoot "check_queue.log"
$stamp = Join-Path $PSScriptRoot "last_failed"
function Get-Waiting { [int](Invoke-RestMethod -Method Post -Uri "$base/rest/v1/rpc/research_waiting" -Headers @{ apikey = $key } -ContentType "application/json" -Body "{}" -TimeoutSec 30) }
function Write-Log($text) { Add-Content -Path $log -Value "$(Get-Date -Format s) $text" }

$n = Get-Waiting
if ($CheckOnly) { "$n waiting"; return }
if ($n -eq 0) { return }
# A run that got nothing done (not signed in, out of usage) would repeat every 15 minutes: wait 6 hours instead.
if ((Test-Path $stamp) -and (Get-Item $stamp).LastWriteTime -gt (Get-Date).AddHours(-6)) { return }

$prompt = ((Get-Content (Join-Path $PSScriptRoot "BRIEF_PROMPT.md") -Raw -Encoding UTF8) -split "(?m)^---\s*$", 2)[1]
$config = Join-Path $PSScriptRoot "mcp.json"
[IO.File]::WriteAllText($config, (@{ mcpServers = @{ supabase = @{ type = "http"; url = $mcpUrl } } } | ConvertTo-Json -Depth 4))
Write-Log "$n waiting, starting Claude"
Set-Location $PSScriptRoot
# Always your own Claude sign-in: never a local proxy or a paid API key left in Windows settings.
Remove-Item Env:ANTHROPIC_BASE_URL, Env:ANTHROPIC_API_KEY, Env:ANTHROPIC_AUTH_TOKEN -ErrorAction SilentlyContinue
# Only web search, web reading and the one database tool: names come from strangers.
$out = $prompt | claude -p --model sonnet --tools "WebSearch,WebFetch" --strict-mcp-config --mcp-config $config --allowedTools "WebSearch,WebFetch,mcp__supabase__execute_sql"
Write-Log ($out -join " | ")
if ((Get-Waiting) -ge $n) { Set-Content -Path $stamp -Value "no progress"; Write-Log "nothing got done; next try in 6 hours" }
elseif (Test-Path $stamp) { Remove-Item $stamp }
