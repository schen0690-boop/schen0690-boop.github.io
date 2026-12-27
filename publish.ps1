param(
    [switch]$BuildOnly,
    [string]$CommitMessage = ""
)

$ErrorActionPreference = 'Stop'
try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch {}
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $Root

$Owner = 'schen0690-boop'
$Repo = 'schen0690-boop.github.io'
$Branch = 'main'
$WorkflowFile = 'deploy-pages.yml'
$LiveBase = 'https://schen0690-boop.github.io'

function Invoke-Native {
    param(
        [Parameter(Mandatory = $true)][string]$File,
        [Parameter(Mandatory = $true)][string[]]$Arguments,
        [Parameter(Mandatory = $true)][string]$Label
    )
    Write-Host ("==> " + $Label)
    $oldEap = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    & $File @Arguments 2>&1 | ForEach-Object { Write-Host ("    " + $_.ToString()) }
    $code = $LASTEXITCODE
    $ErrorActionPreference = $oldEap
    if ($code -ne 0) {
        throw ("Command failed with exit code " + $code + ": " + $Label)
    }
}

function Invoke-GhText {
    param([string[]]$Arguments)
    $ghCmd = Get-Command gh -ErrorAction SilentlyContinue
    $ghPath = if ($ghCmd) { $ghCmd.Source } elseif (Test-Path 'C:\Program Files\GitHub CLI\gh.exe') { 'C:\Program Files\GitHub CLI\gh.exe' } else { $null }
    if (-not $ghPath) { throw 'GitHub CLI (gh.exe) was not found.' }
    $oldEap = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    $out = & $ghPath @Arguments 2>&1
    $code = $LASTEXITCODE
    $ErrorActionPreference = $oldEap
    $text = ($out | ForEach-Object { $_.ToString() }) -join "`n"
    return @{ Code = $code; Text = $text }
}

Write-Host '==> Step 1: Hexo clean and generate'
$hexoBin = Join-Path $Root 'node_modules\.bin\hexo.cmd'
if (-not (Test-Path $hexoBin)) { throw "Hexo CLI not found at $hexoBin. Run npm install first." }
Invoke-Native -File $hexoBin -Arguments @('clean') -Label 'hexo clean'
Invoke-Native -File $hexoBin -Arguments @('generate') -Label 'hexo generate'

Write-Host '==> Step 2: Verify static build output'
$zeroHtml = @(Get-ChildItem (Join-Path $Root 'public') -Recurse -Filter '*.html' -ErrorAction SilentlyContinue | Where-Object { $_.Length -eq 0 })
if ($zeroHtml.Count -gt 0) {
    $names = ($zeroHtml | Select-Object -First 5 -ExpandProperty FullName) -join ', '
    throw ("Build produced empty HTML files: " + $names)
}
$indexFile = Join-Path $Root 'public\index.html'
$indexHtml = Get-Content $indexFile -Raw -Encoding UTF8
if (-not $indexHtml.Contains('cms-app.js') -or -not $indexHtml.Contains('theme.css')) {
    throw 'Generated index.html is missing theme.css or cms-app.js.'
}
$cmsDataFile = Join-Path $Root 'public\cms-data.json'
if (-not (Test-Path $cmsDataFile)) { throw 'public/cms-data.json was not generated.' }
$cmsJson = Get-Content $cmsDataFile -Raw -Encoding UTF8 | ConvertFrom-Json
if (-not $cmsJson.items -or $cmsJson.items.Count -lt 1) { throw 'cms-data.json contains no items.' }
Write-Host ("    Verified build: " + $cmsJson.items.Count + " content items in cms-data.json, 0 empty HTML files.")

if ($BuildOnly) {
    Write-Host '==> BuildOnly mode completed successfully. Nothing pushed.'
    exit 0
}

Write-Host '==> Step 3: Ensure GitHub Pages uses GitHub Actions (build_type=workflow)'
$pagesCheck = Invoke-GhText -Arguments @('api', "repos/$Owner/$Repo/pages")
if ($pagesCheck.Code -eq 0) {
    $pagesObj = $pagesCheck.Text | ConvertFrom-Json
    if ($pagesObj.build_type -ne 'workflow') {
        $putPages = Invoke-GhText -Arguments @('api', '-X', 'PUT', "repos/$Owner/$Repo/pages", '-f', 'build_type=workflow')
        if ($putPages.Code -ne 0) {
            Write-Host ('    WARN: could not set build_type=workflow: ' + $putPages.Text)
        } else {
            Write-Host '    Pages build_type updated to workflow.'
        }
    }
}

Write-Host '==> Step 4: Commit and push source to main'
$gitCmd = (Get-Command git -ErrorAction SilentlyContinue)
$gitExe = if ($gitCmd) { $gitCmd.Source } elseif (Test-Path 'D:\software\Git\cmd\git.exe') { 'D:\software\Git\cmd\git.exe' } else { throw 'git.exe not found.' }
Invoke-Native -File $gitExe -Arguments @('add', '-A') -Label 'git add -A'

$oldEap = $ErrorActionPreference
$ErrorActionPreference = 'Continue'
& $gitExe diff --cached --quiet
$diffCode = $LASTEXITCODE
$ErrorActionPreference = $oldEap
if ($diffCode -ne 0) {
    $msg = if ($CommitMessage.Trim()) { $CommitMessage.Trim() } else { 'Update blog source via publish.ps1 ' + (Get-Date -Format 'yyyy-MM-dd HH:mm:ss') }
    Invoke-Native -File $gitExe -Arguments @('commit', '-m', $msg) -Label 'git commit'
} else {
    Write-Host '    No new source changes to commit.'
}
Invoke-Native -File $gitExe -Arguments @('push', 'origin', $Branch) -Label 'git push origin main'

$headSha = (& $gitExe rev-parse HEAD).Trim()
Write-Host ("    Local HEAD = " + $headSha)

Write-Host '==> Step 5: Wait for GitHub Actions deploy-pages workflow'
$endpoint = "repos/$Owner/$Repo/actions/workflows/$WorkflowFile/runs?branch=$Branch&event=push&per_page=10"
$deadline = (Get-Date).AddMinutes(6)
$targetRun = $null
while ((Get-Date) -lt $deadline) {
    $runsResp = Invoke-GhText -Arguments @('api', $endpoint)
    if ($runsResp.Code -eq 0) {
        $runsObj = $runsResp.Text | ConvertFrom-Json
        $targetRun = $runsObj.workflow_runs | Where-Object { $_.head_sha -eq $headSha } | Select-Object -First 1
        if ($targetRun) {
            Write-Host ("    Run status=" + $targetRun.status + " conclusion=" + $targetRun.conclusion + " url=" + $targetRun.html_url)
            if ($targetRun.status -eq 'completed') { break }
        } else {
            Write-Host '    Waiting for workflow run to appear for this commit...'
        }
    } else {
        Write-Host ('    WARN: gh api runs query failed: ' + $runsResp.Text)
    }
    Start-Sleep -Seconds 10
}

if (-not $targetRun) { throw 'Timed out waiting for deploy-pages workflow run to start.' }
if ($targetRun.status -ne 'completed') { throw ('Timed out waiting for workflow completion. See ' + $targetRun.html_url) }
if ($targetRun.conclusion -ne 'success') { throw ('GitHub Actions deployment failed with conclusion=' + $targetRun.conclusion + '. See ' + $targetRun.html_url) }

Write-Host '==> Step 6: Verify live public URLs'
$cacheBust = $headSha.Substring(0, 8)
$urlsToCheck = @(
    "$LiveBase/?v=$cacheBust",
    "$LiveBase/css/theme.css?v=$cacheBust",
    "$LiveBase/js/cms-app.js?v=$cacheBust",
    "$LiveBase/cms-data.json?v=$cacheBust"
)
foreach ($u in $urlsToCheck) {
    $ok = $false
    for ($i = 0; $i -lt 6; $i++) {
        try {
            $resp = Invoke-WebRequest -Uri $u -UseBasicParsing -TimeoutSec 20
            if ($resp.StatusCode -eq 200) { $ok = $true; break }
        } catch {
            Start-Sleep -Seconds 5
        }
    }
    if (-not $ok) { throw "Live URL check failed: $u" }
    Write-Host ("    OK 200: " + $u)
}

Write-Host ''
Write-Host 'Publish succeeded! Live site:' $LiveBase
exit 0
