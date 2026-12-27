<#
.SYNOPSIS
  One-click publish for the Hexo blog: clean + generate, push source to main,
  push public/ to gh-pages, configure GitHub Pages, then verify the live site.
.PARAMETER Message
  Optional commit message for the source commit on main.
#>
[CmdletBinding()]
param(
  [string]$Message = ""
)

$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot

$RepoSlug = 'schen0690-boop/schen0690-boop.github.io'
$SiteUrl  = 'https://schen0690-boop.github.io/'
$Gh       = 'C:\Program Files\GitHub CLI\gh.exe'
$LogDir   = Join-Path $PSScriptRoot '.logs'
if (-not (Test-Path -LiteralPath $LogDir)) { New-Item -ItemType Directory -Path $LogDir -Force | Out-Null }
$LogFile  = Join-Path $LogDir 'publish.log'
$Utf8NoBom = New-Object System.Text.UTF8Encoding($false)

function Write-Log([string]$Text) {
  $line = '[{0}] {1}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $Text
  Write-Host $line
  [System.IO.File]::AppendAllText($LogFile, $line + "`r`n", $Utf8NoBom)
}

function Fail([string]$Text) {
  Write-Log "ERROR: $Text"
  throw $Text
}

$script:CmdExitFile = Join-Path $LogDir 'cmd-exit.txt'
function Invoke-CmdLine([string]$Exe, [string]$ArgLine, [string]$LogName) {
  $logPath = Join-Path $LogDir $LogName
  $inner = '"{0}" {1} > "{2}" 2>&1 & echo %errorlevel% > "{3}"' -f $Exe, $ArgLine, $logPath, $script:CmdExitFile
  if (Test-Path -LiteralPath $script:CmdExitFile) { Remove-Item -LiteralPath $script:CmdExitFile -Force }
  $ErrorActionPreference = 'Continue'
  cmd.exe /c $inner | Out-Null
  $ErrorActionPreference = 'Stop'
  $code = 1
  if (Test-Path -LiteralPath $script:CmdExitFile) {
    $t = ([System.IO.File]::ReadAllText($script:CmdExitFile)).Trim()
    if ($t -match '^-?\d+$') { $code = [int]$t }
  }
  return @{ Code = $code; Log = $logPath }
}

function Quote-Arg([string]$s) {
  if ($s -match '[\s"&|<>^()]') { return '"' + $s + '"' }
  return $s
}

function Get-OriginUrl {
}

function Show-Tail([string]$Path, [int]$Count = 15) {
  if (Test-Path -LiteralPath $Path) {
    Get-Content -LiteralPath $Path -Tail $Count -Encoding UTF8 | ForEach-Object { Write-Host $_ }
  }
}

function Get-OriginUrl {
  Invoke-CmdLine 'git' 'remote get-url origin' 'git-origin.log'
  if ($r.Code -ne 0) { return $null }
  $u = (Get-Content -LiteralPath $r.Log -Encoding UTF8 | Select-Object -First 1)
  if ($u) { return $u.Trim() }
  return $null
}

$tempDir = $null
$exitCode = 0

try {
  Write-Log '=== publish.ps1 start ==='

  # ---------- 1. Build ----------
  $hexo = Join-Path $PSScriptRoot 'node_modules\.bin\hexo.cmd'
  if (-not (Test-Path -LiteralPath $hexo)) { Fail "hexo CLI not found: $hexo (run npm install)" }

  $r = Invoke-CmdLine $hexo 'clean' 'publish-clean.log'
  if ($r.Code -ne 0) { Show-Tail $r.Log; Fail "hexo clean failed (exit $($r.Code))" }
  $r = Invoke-CmdLine $hexo 'generate' 'publish-generate.log'
  if ($r.Code -ne 0) { Show-Tail $r.Log; Fail "hexo generate failed (exit $($r.Code))" }

  $indexPath = Join-Path $PSScriptRoot 'public\index.html'
  if (-not (Test-Path -LiteralPath $indexPath)) { Fail 'public\index.html not found after generate' }
  $html = [System.IO.File]::ReadAllText($indexPath, [System.Text.Encoding]::UTF8)
  if (-not [regex]::IsMatch($html, '(?s)<head>.*?/css/custom\.css.*?</head>')) {
    Fail 'public/index.html <head> does not reference /css/custom.css'
  }
  Write-Log 'Build OK: public/index.html <head> contains /css/custom.css'

  # ---------- 2. Source commit & push (main) ----------
  $originUrl = Get-OriginUrl
  if (-not $originUrl) {
    if (-not (Test-Path -LiteralPath $Gh)) { Fail "gh CLI not found: $Gh" }
    Invoke-CmdLine $Gh ('repo view {0} --json url' -f $RepoSlug) 'gh-repo-view.log'
    if ($r.Code -ne 0) {
      Write-Log "Repository $RepoSlug not found, creating public repository..."
      Invoke-CmdLine $Gh ('repo create {0} --public --description "Hexo blog: stats and algorithms notes"' -f $RepoSlug) 'gh-repo-create.log'
      if ($r.Code -ne 0) { Show-Tail $r.Log; Fail 'gh repo create failed' }
    } else {
      Write-Log "Repository $RepoSlug exists"
    }
    $originUrl = "https://github.com/$RepoSlug.git"
    Invoke-CmdLine 'git' ('remote add origin {0}' -f (Quote-Arg $originUrl)) 'git-remote.log'
    if ($r.Code -ne 0) { Show-Tail $r.Log; Fail 'git remote add origin failed' }
  } else {
    Write-Log "Using existing origin: $originUrl"
  }

  Invoke-CmdLine 'git' 'add -A' 'git-add.log'
  if ($r.Code -ne 0) { Show-Tail $r.Log; Fail 'git add failed' }

  $df = Invoke-CmdLine 'git' 'diff --cached --quiet' 'git-diff.log'
  $hasStaged = ($df.Code -ne 0)
  if ($hasStaged) {
    if (-not $Message) { $Message = 'Update blog source ' + (Get-Date -Format 'yyyy-MM-dd HH:mm:ss') }
    Invoke-CmdLine 'git' ('commit -m {0}' -f (Quote-Arg $Message)) 'git-commit.log'
    if ($r.Code -ne 0) { Show-Tail $r.Log; Fail 'git commit failed' }
    Write-Log "Committed source: $Message"
  } else {
    Write-Log 'No source changes to commit'
  }

  Invoke-CmdLine 'git' 'push origin main' 'git-push-main.log'
  if ($r.Code -ne 0) { Show-Tail $r.Log; Fail 'git push origin main failed' }
  Write-Log 'Pushed source to origin main'

  # ---------- 3. Publish public/ to gh-pages ----------
  $tempRoot = [System.IO.Path]::GetFullPath($env:TEMP)
  $tempDir = Join-Path $tempRoot ('blog-gh-pages-' + [guid]::NewGuid().ToString('N'))
  New-Item -ItemType Directory -Path $tempDir -Force | Out-Null
  Write-Log "Temp deploy dir: $tempDir"

  $lsr = Invoke-CmdLine 'git' ('ls-remote --heads {0} gh-pages' -f (Quote-Arg $originUrl)) 'git-lsremote.log'
  $lsrText = ''
  if (Test-Path -LiteralPath $lsr.Log) { $lsrText = [System.IO.File]::ReadAllText($lsr.Log) }
  $hasGhPages = ($lsr.Code -eq 0 -and $lsrText -match 'refs/heads/gh-pages')
  if ($hasGhPages) {
    Invoke-CmdLine 'git' ('clone --branch gh-pages --single-branch {0} {1}' -f (Quote-Arg $originUrl), (Quote-Arg $tempDir)) 'git-clone-gh-pages.log'
    if ($r.Code -ne 0) { Show-Tail $r.Log; Fail 'git clone gh-pages failed' }
    Write-Log 'Cloned existing gh-pages branch'
  } else {
    Invoke-CmdLine 'git' ('-C {0} init -b gh-pages' -f (Quote-Arg $tempDir)) 'git-init-gh-pages.log'
    if ($r.Code -ne 0) { Show-Tail $r.Log; Fail 'git init gh-pages failed' }
    Invoke-CmdLine 'git' ('-C {0} remote add origin {1}' -f (Quote-Arg $tempDir), (Quote-Arg $originUrl)) 'git-remote-gh-pages.log'
    if ($r.Code -ne 0) { Show-Tail $r.Log; Fail 'git remote add (gh-pages) failed' }
    Write-Log 'Initialized orphan gh-pages branch'
  }

  # clean temp dir contents except .git
  $resolved = [System.IO.Path]::GetFullPath($tempDir).TrimEnd('\')
  $tempRootTrim = $tempRoot.TrimEnd('\')
  if ([string]::IsNullOrWhiteSpace($resolved) -or $resolved -eq $tempRootTrim -or -not $resolved.StartsWith($tempRootTrim + '\', [System.StringComparison]::OrdinalIgnoreCase)) {
    Fail "Refusing to clean directory outside of TEMP: $resolved"
  }
  Get-ChildItem -LiteralPath $resolved -Force | Where-Object { $_.Name -ne '.git' } | ForEach-Object {
    Remove-Item -LiteralPath $_.FullName -Recurse -Force
  }

  $publicDir = Join-Path $PSScriptRoot 'public'
  Copy-Item -Path (Join-Path $publicDir '*') -Destination $resolved -Recurse -Force
  [System.IO.File]::WriteAllText((Join-Path $resolved '.nojekyll'), '', $Utf8NoBom)
  Write-Log 'Copied public/* and wrote .nojekyll'

  Invoke-CmdLine 'git' ('-C {0} add -A' -f (Quote-Arg $resolved)) 'git-add-pages.log'
  if ($r.Code -ne 0) { Show-Tail $r.Log; Fail 'git add (gh-pages) failed' }
  $dp = Invoke-CmdLine 'git' ('-C {0} diff --cached --quiet' -f (Quote-Arg $resolved)) 'git-diff-pages.log'
  $pagesChanged = ($dp.Code -ne 0)
  if ($pagesChanged) {
    $pagesMsg = 'Deploy site ' + (Get-Date -Format 'yyyy-MM-dd HH:mm:ss')
    Invoke-CmdLine 'git' ('-C {0} commit -m {1}' -f (Quote-Arg $resolved), (Quote-Arg $pagesMsg)) 'git-commit-pages.log'
    if ($r.Code -ne 0) { Show-Tail $r.Log; Fail 'git commit (gh-pages) failed' }
    Write-Log "Committed static site: $pagesMsg"
  } else {
    Write-Log 'No static site changes to commit'
  }

  if ($pagesChanged -or -not $hasGhPages) {
    if (-not $hasGhPages) {
      Invoke-CmdLine 'git' ('-C {0} push -u origin gh-pages' -f (Quote-Arg $resolved)) 'git-push-gh-pages.log'
    } else {
      Invoke-CmdLine 'git' ('-C {0} push origin gh-pages' -f (Quote-Arg $resolved)) 'git-push-gh-pages.log'
    }
    if ($r.Code -ne 0) { Show-Tail $r.Log; Fail 'git push origin gh-pages failed' }
    Write-Log 'Pushed gh-pages'
  } else {
    Write-Log 'gh-pages already up to date, skipping push'
  }

  # ---------- 4. Ensure GitHub Pages config ----------
  if (-not (Test-Path -LiteralPath $Gh)) { Fail "gh CLI not found: $Gh" }
  $pagesApi = "repos/$RepoSlug/pages"
  $pagesGet = Invoke-CmdLine $Gh ('api {0}' -f $pagesApi) 'gh-pages-get.log'
  if ($pagesGet.Code -ne 0) {
    Write-Log 'GitHub Pages not configured yet, enabling gh-pages branch...'
    $pagesBody = '{"source":{"branch":"gh-pages","path":"/"}}'
    $bodyFile = Join-Path $LogDir 'pages-request.json'
    [System.IO.File]::WriteAllText($bodyFile, $pagesBody, $Utf8NoBom)
    Invoke-CmdLine $Gh ('api -X POST {0} --input {1}' -f $pagesApi, (Quote-Arg $bodyFile)) 'gh-pages-post.log'
    if ($r.Code -ne 0) {
      $postLog = Get-Content -LiteralPath $r.Log -Raw -Encoding UTF8
      if ($postLog -match '409|already exists') {
        Write-Log 'Pages already configured (409), updating via PUT...'
        Invoke-CmdLine $Gh ('api -X PUT {0} --input {1}' -f $pagesApi, (Quote-Arg $bodyFile)) 'gh-pages-put.log'
      }
    }
    if ($r.Code -ne 0) {
      # PUT may fail if request includes immutable fields; fall back to -f fields
      Invoke-CmdLine $Gh ('api -X PUT {0} -f "source[branch]=gh-pages" -f "source[path]=/"' -f $pagesApi) 'gh-pages-put2.log'
    }
    if ($r.Code -ne 0) { Show-Tail $r.Log; Fail 'Failed to configure GitHub Pages' }
    Write-Log 'GitHub Pages configured: branch gh-pages, path /'
  } else {
    $pagesJson = Get-Content -LiteralPath $pagesGet.Log -Raw -Encoding UTF8
    $pagesStatus = ''
    $pagesBranch = ''
    try {
      $pj = $pagesJson | ConvertFrom-Json
      if ($pj.status) { $pagesStatus = $pj.status }
      if ($pj.source -and $pj.source.branch) { $pagesBranch = $pj.source.branch }
    } catch { }
    Write-Log "Pages config exists: branch=$pagesBranch status=$pagesStatus"
    if ($pagesBranch -and $pagesBranch -ne 'gh-pages') {
      Write-Log "Pages branch is $pagesBranch, switching to gh-pages..."
      Invoke-CmdLine $Gh ('api -X PUT {0} -f "source[branch]=gh-pages" -f "source[path]=/"' -f $pagesApi) 'gh-pages-put.log'
      if ($r.Code -ne 0) { Show-Tail $r.Log; Fail 'Failed to update GitHub Pages branch' }
    }
  }

  # ---------- 5. Verify live site ----------
  Write-Log "Verifying $SiteUrl (max ~180s)..."
  $deadline = (Get-Date).AddSeconds(180)
  $ok = $false
  $lastErr = ''
  while ((Get-Date) -lt $deadline) {
    $homeOk = $false
    $cssOk = $false
    try {
      $resp = Invoke-WebRequest -Uri $SiteUrl -UseBasicParsing -TimeoutSec 15
      if ($resp.StatusCode -eq 200) {
        $content = $resp.Content
        if ($content -is [byte[]]) { $content = [System.Text.Encoding]::UTF8.GetString($content) }
        if ($content -match '统计与算法笔记') { $homeOk = $true }
      }
    } catch { $lastErr = $_.Exception.Message }
    try {
      $c = Invoke-WebRequest -Uri ($SiteUrl + 'css/custom.css') -UseBasicParsing -TimeoutSec 15
      if ($c.StatusCode -eq 200) { $cssOk = $true }
    } catch { $lastErr = $_.Exception.Message }

    if ($homeOk -and $cssOk) { $ok = $true; break }
    Write-Log ("  waiting... home={0} css={1} {2}" -f $homeOk, $cssOk, $lastErr)
    Start-Sleep -Seconds 12
  }
  if ($ok) {
    Write-Log "Live site verified: $SiteUrl (HTTP 200, title present, css 200)"
  } else {
    Write-Log "WARNING: live verification timed out after 180s (push already done). Last error: $lastErr"
    $exitCode = 2
  }
}
catch {
  Write-Log "FAILED: $($_.Exception.Message)"
  $exitCode = 1
}
finally {
  if ($tempDir) {
    try {
      $full = [System.IO.Path]::GetFullPath($tempDir).TrimEnd('\')
      $tempRootTrim = [System.IO.Path]::GetFullPath($env:TEMP).TrimEnd('\')
      if ($full -and $full -ne $tempRootTrim -and $full.StartsWith($tempRootTrim + '\', [System.StringComparison]::OrdinalIgnoreCase) -and (Test-Path -LiteralPath $full)) {
        Remove-Item -LiteralPath $full -Recurse -Force -ErrorAction SilentlyContinue
        Write-Log "Cleaned temp dir: $full"
      }
    } catch {
      Write-Host "WARN: could not remove temp dir: $tempDir"
    }
  }
}

Write-Log "=== publish.ps1 end (exit $exitCode) ==="
exit $exitCode
