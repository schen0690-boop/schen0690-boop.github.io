<#
.SYNOPSIS
  Create a new Hexo post with a UTF-8 (no BOM) Markdown file and front-matter.
.PARAMETER Title
  Post title (required).
.PARAMETER Publish
  If set, run publish.ps1 after creating the post.
#>
[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)]
  [string]$Title,
  [switch]$Publish
)

$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot

$LogDir = Join-Path $PSScriptRoot '.logs'
if (-not (Test-Path -LiteralPath $LogDir)) { New-Item -ItemType Directory -Path $LogDir -Force | Out-Null }
$LogFile = Join-Path $LogDir 'new-post.log'
$Utf8NoBom = New-Object System.Text.UTF8Encoding($false)

function Write-Log([string]$Text) {
  $line = '[{0}] {1}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $Text
  Write-Host $line
  [System.IO.File]::AppendAllText($LogFile, $line + "`r`n", $Utf8NoBom)
}

try {
  $cleanTitle = $Title.Trim()
  if (-not $cleanTitle) { throw 'Title is empty' }

  # slug: keep CJK / letters / digits, replace other runs with '-'
  $slug = $cleanTitle
  $slug = [regex]::Replace($slug, '[^\w\u4e00-\u9fff-]+', '-')
  $slug = [regex]::Replace($slug, '-{2,}', '-').Trim('-')
  if (-not $slug) { $slug = 'post' }

  $postsDir = Join-Path $PSScriptRoot 'source\_posts'
  if (-not (Test-Path -LiteralPath $postsDir)) { New-Item -ItemType Directory -Path $postsDir -Force | Out-Null }

  $file = Join-Path $postsDir ($slug + '.md')
  $n = 2
  while (Test-Path -LiteralPath $file) {
    $file = Join-Path $postsDir ('{0}-{1}.md' -f $slug, $n)
    $n++
  }

  $now = Get-Date
  $dateStr = $now.ToString('yyyy-MM-dd HH:mm:ss')
  $quotedTitle = '"' + ($cleanTitle -replace '"', '\"') + '"'
  $content = @(
    '---'
    ('title: ' + $quotedTitle)
    ('date: ' + $dateStr)
    'tags:'
    '  - 笔记'
    'categories:'
    '  - 未分类'
    '---'
    ''
    '在这里开始写作。第一段后加 `<!-- more -->`，首页将只显示摘要。'
    ''
    '<!-- more -->'
    ''
  ) -join "`r`n"
  [System.IO.File]::WriteAllText($file, $content, $Utf8NoBom)
  Write-Log ("Created post: {0}" -f $file)
}
catch {
  Write-Log ("FAILED: {0}" -f $_.Exception.Message)
  exit 1
}

if ($Publish) {
  Write-Log 'Running publish.ps1 ...'
  & powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot 'publish.ps1')
  exit $LASTEXITCODE
}
exit 0
