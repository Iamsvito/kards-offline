# 把卡牌檔（工坊匯出的 JSON，或卡牌範本的 CSV）送上 GitHub 的 catalog 資料夾。
# 用法：點兩下「上傳卡牌到GitHub.bat」選檔，或把檔案拖到它上面。
# 登入交給 GitHub 官方的命令列工具（gh），這個程式不會看到、也不會儲存密碼或權杖。
param([switch]$Yes, [Parameter(ValueFromRemainingArguments = $true)][string[]]$Files)
$Repo = 'Iamsvito/kards-offline'
$Folder = 'catalog'
$MaxBytes = 20MB
# gh 會把訊息寫到 stderr，所以不能設成 Stop；每一步自己檢查結果
$ErrorActionPreference = 'Continue'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false
$Utf8 = New-Object System.Text.UTF8Encoding $false, $true
$script:Gh = 'gh'

function Stop-Tool([string]$Text) { Write-Host ''; Write-Host $Text -ForegroundColor Red; exit 1 }
function Confirm-Step([string]$Text) { if ($Yes) { return $true }; return (Read-Host "$Text（輸入 y 繼續）") -eq 'y' }
# 呼叫 GitHub；有內容要送時先寫成暫存檔，用完就刪
function Invoke-Api([string]$Method, [string]$Path, [string]$Json) {
  $url = "repos/$Repo/$Path".TrimEnd('/')
  if ($Json) {
    $tmp = [IO.Path]::GetTempFileName()
    try { [IO.File]::WriteAllText($tmp, $Json, (New-Object System.Text.UTF8Encoding $false)); $out = & $script:Gh api -X $Method $url --input $tmp } finally { Remove-Item $tmp -Force }
  } else { $out = & $script:Gh api -X $Method $url }
  if ($LASTEXITCODE -ne 0) { Stop-Tool "GitHub 沒有接受這一步（$Path）。上面是它說的原因，GitHub 上的卡牌沒有改變。" }
  return (($out -join "`n") | ConvertFrom-Json)
}
function Find-Gh {
  if (Get-Command gh -ErrorAction SilentlyContinue) { return 'gh' }
  if ($env:ProgramFiles) { $p = Join-Path $env:ProgramFiles 'GitHub CLI\gh.exe'; if (Test-Path $p) { return $p } }
  return $null
}
function Get-CardIds($Data) { return @($Data.cards | ForEach-Object { $_.id } | Where-Object { $_ }) }

# 1. 選檔
if (-not $Files) {
  Add-Type -AssemblyName System.Windows.Forms
  $dialog = New-Object System.Windows.Forms.OpenFileDialog
  $dialog.Title = '選擇要放上 GitHub 的卡牌檔'; $dialog.Filter = '卡牌檔 (*.json;*.csv)|*.json;*.csv'; $dialog.Multiselect = $true
  if ($dialog.ShowDialog() -ne 'OK') { Write-Host '沒有選檔案，什麼都沒做。'; exit 0 }
  $Files = $dialog.FileNames
}

# 2. 檢查檔案
$items = @(); $newIds = @(); $names = @{}
foreach ($f in $Files) {
  if (-not (Test-Path -LiteralPath $f -PathType Leaf)) { Stop-Tool "找不到檔案：$f" }
  $name = [IO.Path]::GetFileName($f); $bytes = [IO.File]::ReadAllBytes((Resolve-Path -LiteralPath $f).ProviderPath)
  if ($name -notmatch '\.(json|csv)$') { Stop-Tool "只能上傳 JSON 或 CSV：$name" }
  if ($bytes.Length -gt $MaxBytes) { Stop-Tool "$name 超過 20 MB。請在工坊用「匯出上傳用」，它不含背景音樂。" }
  if ($names.ContainsKey($name)) { Stop-Tool "有兩個檔案都叫 $name" }
  $names[$name] = $true
  if ($name -match '\.json$') {
    $data = $null
    try { $data = $Utf8.GetString($bytes).TrimStart([char]0xFEFF) | ConvertFrom-Json } catch { }
    if ($null -eq $data -or $null -eq $data.cards) { Stop-Tool "$name 不是卡牌檔。請在工坊按「匯出上傳用」，或在圖鑑按「匯出匯入的卡」。" }
    $ids = Get-CardIds $data
    if ($ids.Count -eq 0) { Stop-Tool "$name 裡沒有卡牌" }
    foreach ($id in $ids) { if ($newIds -ccontains $id) { Stop-Tool "同一張卡出現兩次（$id），請只選最新的檔案" }; $newIds += $id }
    Write-Host "$name：$($ids.Count) 張卡（$((@($data.cards | Select-Object -First 8 | ForEach-Object { $_.name })) -join '、')$(if ($ids.Count -gt 8) { '…' })）"
  } else { Write-Host "$name：試算表，內容由 GitHub 檢查" }
  $items += @{ name = $name; bytes = $bytes }
}

# 3. GitHub 工具和登入
$script:Gh = Find-Gh
if (-not $script:Gh) {
  Write-Host ''; Write-Host '第一次使用要先安裝 GitHub 官方的命令列工具（GitHub CLI）。'
  if (-not (Get-Command winget -ErrorAction SilentlyContinue)) { Stop-Tool '請到 https://cli.github.com 下載安裝，再執行一次。' }
  if (-not (Confirm-Step '要現在安裝嗎？')) { exit 0 }
  winget install --id GitHub.cli --exact --source winget
  $script:Gh = Find-Gh
  if (-not $script:Gh) { Stop-Tool '安裝完還找不到，請關掉這個視窗再執行一次。' }
}
& $script:Gh auth token --hostname github.com | Out-Null
if ($LASTEXITCODE -ne 0) {
  Write-Host ''; Write-Host '接下來會開瀏覽器，請用你的 GitHub 帳號登入。只有第一次需要。'
  & $script:Gh auth login --hostname github.com --git-protocol https --web
  if ($LASTEXITCODE -ne 0) { Stop-Tool '沒有登入成功，什麼都沒上傳。' }
}
if (-not (Invoke-Api GET '' '').permissions.push) { Stop-Tool "目前登入的帳號不能修改 $Repo。請執行 gh auth switch 換成擁有它的帳號。" }

# 4. 看看會蓋掉什麼
$head = (Invoke-Api GET 'git/ref/heads/main' '').object.sha
$base = (Invoke-Api GET "git/commits/$head" '').tree.sha
$all = @((Invoke-Api GET "git/trees/${base}?recursive=1" '').tree)
if (-not ($all | Where-Object { $_.path -eq '.github/workflows/card-database-sync.yml' })) { Stop-Tool 'GitHub 上的遊戲還沒有同步功能，請先合併那個拉取請求。什麼都沒上傳。' }
$tree = @($all | Where-Object { $_.path -like "$Folder/*" -and $_.type -eq 'blob' })
$delete = @()
foreach ($t in $tree) {
  $old = $t.path.Substring($Folder.Length + 1)
  if ($names.ContainsKey($old)) { Write-Host "會蓋掉 GitHub 上的 $old"; continue }
  if ($old -notmatch '\.json$' -or $newIds.Count -eq 0) { continue }
  $ids = @()
  try { $ids = Get-CardIds ($Utf8.GetString([Convert]::FromBase64String((Invoke-Api GET "git/blobs/$($t.sha)" '').content)).TrimStart([char]0xFEFF) | ConvertFrom-Json) } catch { continue }
  $same = @($ids | Where-Object { $newIds -ccontains $_ })
  if ($same.Count -eq 0) { continue }
  # 同一張卡不能同時在兩個檔案裡，不然整批都不會更新
  if ($same.Count -lt $ids.Count) { Stop-Tool "GitHub 上的 $old 有 $($same.Count) 張同樣的卡，另外還有 $($ids.Count - $same.Count) 張這次沒有。請改用包含全部卡牌的檔案，什麼都沒上傳。" }
  $delete += $t.path; Write-Host "會用新檔案取代 GitHub 上的 $old（裡面的卡這次都有）"
}
Write-Host ''; Write-Host "這個儲存庫是公開的，任何人都看得到上傳的內容。只放你有權公開的卡。" -ForegroundColor Yellow
if (-not (Confirm-Step "要把 $($items.Count) 個檔案放上 GitHub 嗎？")) { Write-Host '已取消，什麼都沒上傳。'; exit 0 }

# 5. 一次送出：全部成功才會出現在 GitHub 上
$entries = @()
foreach ($i in $items) {
  $blob = Invoke-Api POST 'git/blobs' ('{"encoding":"base64","content":"' + [Convert]::ToBase64String($i.bytes) + '"}')
  $entries += @{ path = "$Folder/$($i.name)"; mode = '100644'; type = 'blob'; sha = $blob.sha }
}
foreach ($d in $delete) { $entries += @{ path = $d; mode = '100644'; type = 'blob'; sha = $null } }
$newTree = Invoke-Api POST 'git/trees' (@{ base_tree = $base; tree = @($entries) } | ConvertTo-Json -Depth 5 -Compress)
if ($newTree.sha -eq $base) { Write-Host 'GitHub 上已經是一樣的內容，不用更新。' -ForegroundColor Green; exit 0 }
$commit = Invoke-Api POST 'git/commits' (@{ message = "上傳卡牌：$(($items | ForEach-Object { $_.name }) -join '、')"; tree = $newTree.sha; parents = @($head) } | ConvertTo-Json -Compress)
Invoke-Api PATCH 'git/refs/heads/main' (@{ sha = $commit.sha; force = $false } | ConvertTo-Json -Compress) | Out-Null
Write-Host '已經放上 GitHub，正在等它檢查卡牌（大約一兩分鐘，可以先關掉視窗）。' -ForegroundColor Green

# 6. 等檢查結果
for ($n = 0; $n -lt 40; $n++) {
  Start-Sleep -Seconds $(if ($env:UPLOAD_CARDS_WAIT) { [int]$env:UPLOAD_CARDS_WAIT } else { 10 })
  $run = (Invoke-Api GET "actions/runs?head_sha=$($commit.sha)" '').workflow_runs | Where-Object { $_.path -like '*card-database-sync.yml*' } | Select-Object -First 1
  if (-not $run -or $run.status -ne 'completed') { continue }
  if ($run.conclusion -eq 'success') { Write-Host '檢查通過。再過一兩分鐘，重新整理網頁版就有新卡；單檔版到「設定」按「立即同步」。' -ForegroundColor Green; exit 0 }
  Stop-Tool "卡牌檢查沒有通過，遊戲維持原本的資料。原因寫在這裡：$($run.html_url)"
}
Write-Host "檢查還沒跑完，結果看這裡：https://github.com/$Repo/actions"
