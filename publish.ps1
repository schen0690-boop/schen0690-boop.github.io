# publish.ps1 - one-click build and publish for the Hexo blog.
# Flow: hexo clean + generate -> verify -> commit/push source to origin main
#       -> push public/ to gh-pages via a temp clone -> ensure GitHub Pages
#       -> poll the public site. Pure ASCII on purpose (Windows PowerShell 5.1 safe).
[CmdletBinding()]
param(
  [string]$Message = ''
)

$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot

$RepoSlug = 'schen0690-boop/schen0690-boop.github.io'
$RepoUrl  = 'https://github.com/schen0690-boop/schen0690-boop.github.io.git'
$SiteUrl  = 'https://schen0690-boop.github.io/'
$Gh       = 'C:\Program Files\GitHub CLI\gh.exe'
$LogDir   = Join-Path $PSScriptRoot '.logs'
if (-not (Test-Path -LiteralPath $LogDir)) { New-Item -ItemType Directory -Path $LogDir -Force | Out-Null }
$LogFile  = Join-Path $LogDir 'publish.log'
$Utf8     = New-Object System.Text.UTF8Encoding($false)

function Write-Log([string]$Text) {
  $line = '[{0}] {1}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $Text
  Write-Host $line
  [System.IO.File]::AppendAllText($LogFile, $line + "`r`n", $Utf8)
}

function Show-Tail([string]$Path) {
  if (Test-Path -LiteralPath $Path) {
    Get-Content -LiteralPath $Path -Tail 15 -ErrorAction SilentlyContinue | ForEach-Object { Write-Host $_ }
  }
}

# Run an external command, redirect all output to a log file, return the exit code.
function Invoke-Logged([string]$Exe, [string[]]$ArgList, [string]$LogName) {
  $logPath = Join-Path $LogDir $LogName
  $prev = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  & $Exe @ArgList *> $logPath
  $code = $LASTEXITCODE
  $ErrorActionPreference = $prev
  return $code
}

function Get-GitString([string[]]$ArgList, [string]$LogName) {
  $logPath = Join-Path $LogDir $LogName
  $prev = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  & git @ArgList *> $logPath
  $code = $LASTEXITCODE
  $ErrorActionPreference = $prev
  $text = ''
  if (Test-Path -LiteralPath $logPath) { $text = [System.IO.File]::ReadAllText($logPath, $Utf8) }
  return @{ Code = $code; Text = $text }
}

$tempDir = $null
$exitCode = 0

try {
  Write-Log '=== publish.ps1 start ==='

  # ---------- 1. Build with official hexo CLI ----------
  $hexo = Join-Path $PSScriptRoot 'node_modules\.bin\hexo.cmd'
  if (-not (Test-Path -LiteralPath $hexo)) { throw "hexo CLI not found: $hexo (run npm install)" }

  $codeClean = Invoke-Logged $hexo @('clean') 'publish-clean.log'
  if ($codeClean -ne 0) { Show-Tail (Join-Path $LogDir 'publish-clean.log'); throw "hexo clean failed (exit $codeClean)" }

  $codeGen = Invoke-Logged $hexo @('generate') 'publish-generate.log'
  if ($codeGen -ne 0) { Show-Tail (Join-Path $LogDir 'publish-generate.log'); throw "hexo generate failed (exit $codeGen)" }
  Write-Log 'hexo clean + generate OK'

  $indexPath = Join-Path $PSScriptRoot 'public\index.html'
  if (-not (Test-Path -LiteralPath $indexPath)) { throw 'public\index.html not found after generate' }
  $html = [System.IO.File]::ReadAllText($indexPath, [System.Text.Encoding]::UTF8)
  if (-not [regex]::IsMatch($html, '(?s)<head>.*?/css/custom\.css.*?</head>')) {
    throw 'public/index.html <head> does not reference /css/custom.css - refusing to publish'
  }
  Write-Log 'Verified: public/index.html <head> references /css/custom.css'

  # ---------- 2. Commit and push source to origin main ----------
  $codeAdd = Invoke-Logged 'git' @('add', '-A') 'publish-git-add.log'
  if ($codeAdd -ne 0) { Show-Tail (Join-Path $LogDir 'publish-git-add.log'); throw "git add failed (exit $codeAdd)" }

  $staged = @(& git status --porcelain)
  $stagedCount = ($staged | Where-Object { $_ -and $_.Trim() }).Count
  Write-Log "Staged source changes: $stagedCount"

  if ($stagedCount -gt 0) {
    $msg = $Message
    if (-not $msg) { $msg = 'Update blog source ' + (Get-Date -Format 'yyyy-MM-dd HH:mm:ss') }
    $codeCommit = Invoke-Logged 'git' @('commit', '-m', $msg) 'publish-git-commit.log'
    if ($codeCommit -ne 0) { Show-Tail (Join-Path $LogDir 'publish-git-commit.log'); throw "git commit failed (exit $codeCommit)" }
    Write-Log "Committed source: $msg"

    $codePushMain = Invoke-Logged 'git' @('push', 'origin', 'main') 'publish-git-push-main.log'
    if ($codePushMain -ne 0) { Show-Tail (Join-Path $LogDir 'publish-git-push-main.log'); throw "git push origin main failed (exit $codePushMain)" }
    Write-Log 'Pushed source to origin main'
  } else {
    Write-Log 'No source changes to commit'
  }

  # ---------- 3. Deploy static site to gh-pages ----------
  $tempRoot = [System.IO.Path]::GetFullPath($env:TEMP).TrimEnd('\')
  $tempDir = Join-Path $tempRoot ('blog-gh-pages-' + [guid]::NewGuid().ToString('N'))
  New-Item -ItemType Directory -Path $tempDir -Force | Out-Null
  Write-Log "Temp deploy dir: $tempDir"

  $lsRemote = Get-GitString @('ls-remote', '--heads', $RepoUrl, 'gh-pages') 'publish-lsremote.log'
  $hasGhPages = ($lsRemote.Code -eq 0 -and $lsRemote.Text -match 'refs/heads/gh-pages')

  if ($hasGhPages) {
    $codeClone = Invoke-Logged 'git' @('clone', '--branch', 'gh-pages', '--single-branch', $RepoUrl, $tempDir) 'publish-clone-gh-pages.log'
    if ($codeClone -ne 0) { Show-Tail (Join-Path $LogDir 'publish-clone-gh-pages.log'); throw "git clone gh-pages failed (exit $codeClone)" }
    Write-Log 'Cloned existing gh-pages branch'
  } else {
    $codeInit = Invoke-Logged 'git' @('-C', $tempDir, 'init') 'publish-init-gh-pages.log'
    if ($codeInit -ne 0) { throw "git init failed (exit $codeInit)" }
    $codeOrphan = Invoke-Logged 'git' @('-C', $tempDir, 'checkout', '--orphan', 'gh-pages') 'publish-orphan-gh-pages.log'
    if ($codeOrphan -ne 0) { Show-Tail (Join-Path $LogDir 'publish-orphan-gh-pages.log'); throw "git checkout --orphan gh-pages failed (exit $codeOrphan)" }
    $codeRemote = Invoke-Logged 'git' @('-C', $tempDir, 'remote', 'add', 'origin', $RepoUrl) 'publish-remote-gh-pages.log'
    if ($codeRemote -ne 0) { Show-Tail (Join-Path $LogDir 'publish-remote-gh-pages.log'); throw "git remote add failed (exit $codeRemote)" }
    Write-Log 'Initialized orphan gh-pages branch'
  }

  # Clean temp dir except .git, after validating it is inside TEMP and not empty.
  $resolvedTmp = (Resolve-Path -LiteralPath $tempDir).Path.TrimEnd('\')
  if ([string]::IsNullOrWhiteSpace($resolvedTmp) -or $resolvedTmp -eq $tempRoot -or -not $resolvedTmp.StartsWith($tempRoot + '\', [System.StringComparison]::OrdinalIgnoreCase)) {
    throw "Refusing to clean directory outside TEMP: $resolvedTmp"
  }
  $others = @(Get-ChildItem -LiteralPath $resolvedTmp -Force | Where-Object { $_.Name -ne '.git' })
  foreach ($item in $others) { Remove-Item -LiteralPath $item.FullName -Recurse -Force }
  Write-Log "Cleaned $($others.Count) old entries in temp dir"

  $publicDir = Join-Path $PSScriptRoot 'public'
  Copy-Item -Path (Join-Path $publicDir '*') -Destination $resolvedTmp -Recurse -Force
  [System.IO.File]::WriteAllText((Join-Path $resolvedTmp '.nojekyll'), '', $Utf8)
  Write-Log 'Copied public/* and wrote .nojekyll'

  $codeAddPages = Invoke-Logged 'git' @('-C', $resolvedTmp, 'add', '-A') 'publish-git-add-pages.log'
  if ($codeAddPages -ne 0) { Show-Tail (Join-Path $LogDir 'publish-git-add-pages.log'); throw "git add (gh-pages) failed (exit $codeAddPages)" }

  $pagesStatus = @(& git -C $resolvedTmp status --porcelain)
  $pagesCount = ($pagesStatus | Where-Object { $_ -and $_.Trim() }).Count
  Write-Log "Staged static site changes: $pagesCount"

  if ($pagesCount -gt 0) {
    $pagesMsg = 'Deploy site ' + (Get-Date -Format 'yyyy-MM-dd HH:mm:ss')
    $codeCommitPages = Invoke-Logged 'git' @('-C', $resolvedTmp, 'commit', '-m', $pagesMsg) 'publish-git-commit-pages.log'
    if ($codeCommitPages -ne 0) { Show-Tail (Join-Path $LogDir 'publish-git-commit-pages.log'); throw "git commit (gh-pages) failed (exit $codeCommitPages)" }
    Write-Log "Committed static site: $pagesMsg"
  } else {
    Write-Log 'No static site changes to commit'
  }

  # HEAD of gh-pages to be built by GitHub Pages (new deploy commit or existing HEAD).
  & git -C $resolvedTmp rev-parse HEAD *> (Join-Path $LogDir 'publish-deploy-sha.log')
  $deploySha = ((Get-Content -LiteralPath (Join-Path $LogDir 'publish-deploy-sha.log') | Select-Object -First 1) + '').Trim()
  if (-not $deploySha) { throw 'Could not resolve gh-pages HEAD sha' }
  Write-Log "gh-pages HEAD: $deploySha"
  if ($pagesCount -eq 0) { & git -C $resolvedTmp fetch origin gh-pages *> (Join-Path $LogDir 'publish-fetch-pages.log') }

  if ($pagesCount -gt 0 -or -not $hasGhPages) {
    $codePushPages = Invoke-Logged 'git' @('-C', $resolvedTmp, 'push', '-u', 'origin', 'gh-pages') 'publish-git-push-gh-pages.log'
    if ($codePushPages -ne 0) { Show-Tail (Join-Path $LogDir 'publish-git-push-gh-pages.log'); throw "git push origin gh-pages failed (exit $codePushPages)" }
    Write-Log 'Pushed gh-pages to origin'
  } else {
    Write-Log 'gh-pages already up to date'
  }

  # ---------- 4. Ensure GitHub Pages source is gh-pages / ----------
  if (-not (Test-Path -LiteralPath $Gh)) { throw "gh CLI not found: $Gh" }
  $pagesApi = "repos/$RepoSlug/pages"
  $bodyFile = Join-Path $LogDir 'pages-body.json'
  [System.IO.File]::WriteAllText($bodyFile, '{"build_type":"legacy","source":{"branch":"gh-pages","path":"/"}}', $Utf8)

  & $Gh api $pagesApi *> (Join-Path $LogDir 'publish-pages-get1.log')
  $codePagesGet = $LASTEXITCODE
  if ($codePagesGet -ne 0) {
    Write-Log "GitHub Pages not configured yet (GET exit $codePagesGet); creating with POST..."
    & $Gh api $pagesApi -X POST --input $bodyFile *> (Join-Path $LogDir 'publish-pages-post.log')
    $codePagesPost = $LASTEXITCODE
    if ($codePagesPost -ne 0) {
      Write-Log "POST failed (exit $codePagesPost); trying PUT..."
      & $Gh api $pagesApi -X PUT --input $bodyFile *> (Join-Path $LogDir 'publish-pages-put.log')
      $codePagesPut = $LASTEXITCODE
      if ($codePagesPut -ne 0) {
        Show-Tail (Join-Path $LogDir 'publish-pages-put.log')
        throw "Failed to configure GitHub Pages via gh api (POST $codePagesPost, PUT $codePagesPut)"
      }
    }
    Write-Log 'GitHub Pages configured (gh-pages, /)'
  }

  $pagesText = ''
  & $Gh api $pagesApi *> (Join-Path $LogDir 'publish-pages-get2.log')
  $codePagesGet2 = $LASTEXITCODE
  if ($codePagesGet2 -ne 0) {
    Show-Tail (Join-Path $LogDir 'publish-pages-get2.log')
    throw "gh api GET pages failed (exit $codePagesGet2)"
  }
  $pagesText = [System.IO.File]::ReadAllText((Join-Path $LogDir 'publish-pages-get2.log'), $Utf8)
  $branchOk = ($pagesText -match '"branch"\s*:\s*"gh-pages"')
  $buildTypeOk = ($pagesText -match '"build_type"\s*:\s*"legacy"')
  if (-not ($branchOk -and $buildTypeOk)) {
    Write-Log "Pages config mismatch (branchGhPages=$branchOk buildTypeLegacy=$buildTypeOk); applying PUT once..."
    & $Gh api $pagesApi -X PUT --input $bodyFile *> (Join-Path $LogDir 'publish-pages-put2.log')
    $codePut2 = $LASTEXITCODE
    if ($codePut2 -ne 0) { Show-Tail (Join-Path $LogDir 'publish-pages-put2.log'); throw "gh api PUT pages failed (exit $codePut2)" }
    & $Gh api $pagesApi *> (Join-Path $LogDir 'publish-pages-get3.log')
    $pagesText = [System.IO.File]::ReadAllText((Join-Path $LogDir 'publish-pages-get3.log'), $Utf8)
    if (-not ($pagesText -match '"branch"\s*:\s*"gh-pages"' -and $pagesText -match '"build_type"\s*:\s*"legacy"')) {
      throw 'GitHub Pages config still not legacy/gh-pages after PUT'
    }
  }
  Write-Log 'GitHub Pages config confirmed: build_type=legacy branch=gh-pages path=/'

  # ---------- 5. Poll latest Pages build + public site (12s x 20 = 240s) ----------
  Write-Log "Polling GitHub Pages build and $SiteUrl ..."
  $verified = $false
  $lastError = ''
  $rebuildTriggered = $false
  $buildsApi = "repos/$RepoSlug/pages/builds"
  $latestBuildLog = Join-Path $LogDir 'publish-pages-build-latest.log'
  for ($i = 1; $i -le 20; $i++) {
    $buildOk = $false
    $buildInfo = ''
    & $Gh api ($buildsApi + '/latest') *> $latestBuildLog
    if ($LASTEXITCODE -eq 0) {
      $buildInfo = [System.IO.File]::ReadAllText($latestBuildLog, $Utf8)
      $bCommit = ''; $bStatus = ''; $bSha = ''
      if ($buildInfo -match '"commit"\s*:\s*"([^"]*)"') { $bCommit = $Matches[1] }
      if ($buildInfo -match '"status"\s*:\s*"([^"]*)"') { $bStatus = $Matches[1] }
      if ($buildInfo -match '"sha"\s*:\s*"([^"]*)"') { $bSha = $Matches[1] }
      if ($pagesCount -gt 0) {
        $matchesDeploy = ($bCommit -eq $deploySha -or ($bCommit -eq '' -and $bSha -eq $deploySha))
        $buildOk = ($matchesDeploy -and $bStatus -eq 'built')
        if ($matchesDeploy -and $bStatus -eq 'errored' -and -not $rebuildTriggered) {
          Write-Log 'Latest build for deploy commit errored; triggering one rebuild...'
          & $Gh api $buildsApi -X POST *> (Join-Path $LogDir 'publish-pages-rebuild.log')
          if ($LASTEXITCODE -ne 0) { Show-Tail (Join-Path $LogDir 'publish-pages-rebuild.log') }
          $rebuildTriggered = $true
        }
      } else {
        $buildOk = ($bStatus -eq 'built')
        if ($bStatus -eq 'errored' -and -not $rebuildTriggered) {
          Write-Log 'Latest build errored; triggering one rebuild...'
          & $Gh api $buildsApi -X POST *> (Join-Path $LogDir 'publish-pages-rebuild.log')
          $rebuildTriggered = $true
        }
      }
      $buildInfo = "commit=$bCommit status=$bStatus"
    } else {
      $buildInfo = 'pages/builds/latest request failed'
    }

    $homeOk = $false
    $cssOk = $false
    try {
      $resp = Invoke-WebRequest -Uri $SiteUrl -UseBasicParsing -TimeoutSec 15
      if ($resp.StatusCode -eq 200) { $homeOk = $true }
    } catch { $lastError = $_.Exception.Message }
    try {
      $respCss = Invoke-WebRequest -Uri ($SiteUrl + 'css/custom.css') -UseBasicParsing -TimeoutSec 15
      if ($respCss.StatusCode -eq 200) { $cssOk = $true }
    } catch { $lastError = $_.Exception.Message }

    if ($buildOk -and $homeOk -and $cssOk) { $verified = $true; break }
    Write-Log ("  attempt {0}/20: buildOk={1} ({2}) deploySha={3} newStatic={4} home={5} css={6} lastError={7}" -f $i, $buildOk, $buildInfo, $deploySha, $pagesCount, $homeOk, $cssOk, $lastError)
    Start-Sleep -Seconds 12
  }

  if ($verified) {
    Write-Log "Live site verified: $SiteUrl (home 200, css 200)"
  } else {
    Write-Log "WARNING: live verification timed out after 240s; push already done. Last error: $lastError"
    $exitCode = 2
  }
}
catch {
  Write-Log ("FAILED: {0}" -f $_.Exception.Message)
  $exitCode = 1
}
finally {
  if ($tempDir) {
    try {
      $full = [System.IO.Path]::GetFullPath($tempDir).TrimEnd('\')
      $troot = [System.IO.Path]::GetFullPath($env:TEMP).TrimEnd('\')
      if ($full -and $full -ne $troot -and $full.StartsWith($troot + '\', [System.StringComparison]::OrdinalIgnoreCase) -and (Test-Path -LiteralPath $full)) {
        Remove-Item -LiteralPath $full -Recurse -Force -ErrorAction SilentlyContinue
        Write-Log "Removed temp dir: $full"
      }
    } catch {
      Write-Host "WARN: could not remove temp dir: $tempDir"
    }
  }
}

Write-Log "=== publish.ps1 end (exit $exitCode) ==="
exit $exitCode
