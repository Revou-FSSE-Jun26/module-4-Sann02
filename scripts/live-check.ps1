# Smoke test for a deployed RevoTask API. Usage: pwsh scripts/live-check.ps1 -Base https://<api-host>
param([Parameter(Mandatory)][string]$Base, [string]$Origin = '')
$ProgressPreference = 'SilentlyContinue'
$times = New-Object System.Collections.Generic.List[double]
$script:failures = 0

function Call([string]$Method, [string]$Path, $Body = $null, [string]$Token = '', [int]$Expect = 200) {
  $headers = @{}
  if ($Token) { $headers.Authorization = "Bearer $Token" }
  $req = @{ Uri = "$Base$Path"; Method = $Method; Headers = $headers; TimeoutSec = 40; UseBasicParsing = $true; SkipHttpErrorCheck = $true }
  if ($null -ne $Body) { $req.Body = ($Body | ConvertTo-Json -Compress); $req.ContentType = 'application/json' }
  $sw = [Diagnostics.Stopwatch]::StartNew()
  $res = Invoke-WebRequest @req
  $ms = $sw.ElapsedMilliseconds
  $times.Add($ms)
  $ok = $res.StatusCode -eq $Expect
  if (-not $ok) { $script:failures++ }
  $label = "$Method $($Path.Split('?')[0] -replace '[0-9a-f]{8}-[0-9a-f-]{27}', '<id>')"
  Write-Host ('{0,-4} {1,-38} {2} (want {3}) {4,5} ms' -f ($(if ($ok) { 'PASS' } else { 'FAIL' })), $label, $res.StatusCode, $Expect, $ms)
  if ($res.Content) { return ($res.Content | ConvertFrom-Json) }
}

$email = "live$(Get-Date -Format yyyyMMddHHmmss)@example.com"
$null = Call GET '/api/health'
$null = Call POST '/api/auth/register' @{ name = 'Live Check'; email = $email; password = 'Passw0rd!123' } -Expect 201
$login = Call POST '/api/auth/login' @{ email = $email; password = 'Passw0rd!123' }
$tok = $login.data.token
$null = Call POST '/api/auth/login' @{ email = $email; password = 'wrong-pass' } -Expect 401
$me = Call GET '/api/users/me' -Token $tok
"     users/me has no password field: $(-not ($me.data.PSObject.Properties.Name -match 'password'))"
$null = Call PATCH '/api/users/me' @{ password = 'x' } -Token $tok -Expect 400
$null = Call GET '/api/boards' -Expect 401
$board = (Call POST '/api/boards' @{ name = 'Live Board' } -Token $tok -Expect 201).data
$null = Call GET '/api/boards' -Token $tok
$c1 = (Call POST "/api/boards/$($board.id)/columns" @{ name = 'To Do' } -Token $tok -Expect 201).data
$c2 = (Call POST "/api/boards/$($board.id)/columns" @{ name = 'Done' } -Token $tok -Expect 201).data
$null = Call PATCH "/api/columns/$($c1.id)" @{ name = 'Backlog' } -Token $tok
$null = Call PATCH "/api/boards/$($board.id)/columns/reorder" @{ column_id = $c2.id; order = 100.5 } -Token $tok
$card = (Call POST "/api/columns/$($c1.id)/cards" @{ title = 'Live card' } -Token $tok -Expect 201).data
$null = Call PATCH "/api/cards/$($card.id)" @{ label = 'live' } -Token $tok
$null = Call PATCH "/api/cards/$($card.id)/position" @{ column_id = $c2.id; order = 512.5 } -Token $tok
$detail = Call GET "/api/boards/$($board.id)" -Token $tok
$done = $detail.data.columns | Where-Object { $_.name -eq 'Done' }
"     card persisted in Done after reload: $([bool]($done.cards | Where-Object { $_.id -eq $card.id }))"
$cm = (Call POST "/api/cards/$($card.id)/comments" @{ content = 'hi' } -Token $tok -Expect 201).data
$null = Call POST "/api/cards/$($card.id)/comments" @{} -Token $tok -Expect 400
$null = Call POST "/api/cards/$($card.id)/comments" @{ content = 'x' } -Expect 401
$null = Call GET "/api/cards/$($card.id)/comments" -Token $tok
$null = Call PATCH "/api/comments/$($cm.id)" @{ content = 'edited' } -Token $tok
$notes = Call GET '/api/notifications?page=1&per_page=5' -Token $tok
"     unread notifications: $($notes.meta.unread_count)"
$null = Call PATCH "/api/notifications/$($notes.data[0].id)/read" -Token $tok
$stats = Call GET "/api/boards/$($board.id)/analytics" -Token $tok
"     completed_this_week: $($stats.data.completed_this_week)"
$found = Call GET '/api/cards?search=Live' -Token $tok
"     search found: $(@($found.data).Count)"
$null = Call GET '/api/cards?assignee=me' -Token $tok
$null = Call DELETE "/api/comments/$($cm.id)" -Token $tok
$null = Call DELETE "/api/cards/$($card.id)" -Token $tok
$null = Call DELETE "/api/columns/$($c1.id)" -Token $tok
$null = Call DELETE "/api/boards/$($board.id)" -Token $tok

if ($Origin) {
  $pre = Invoke-WebRequest "$Base/api/boards" -Method OPTIONS -UseBasicParsing -SkipHttpErrorCheck -Headers @{ Origin = $Origin; 'Access-Control-Request-Method' = 'GET'; 'Access-Control-Request-Headers' = 'authorization' }
  "     CORS allows $Origin : $(@($pre.Headers['Access-Control-Allow-Origin']) -contains $Origin)"
}

$sorted = $times | Sort-Object
$p95 = $sorted[[math]::Ceiling($sorted.Count * 0.95) - 1]
"requests: $($times.Count)  failures: $($script:failures)  median: $($sorted[[int]($sorted.Count / 2)]) ms  p95: $p95 ms"
