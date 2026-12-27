# new-post.ps1 - create a new Hexo post under source/_posts and optionally publish it.
# Pure ASCII script source; the generated Markdown is written as UTF-8 with BOM so
# Windows PowerShell 5.1 tools read Chinese text correctly.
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
$Utf8Bom = New-Object System.Text.UTF8Encoding($true)

function Write-Log([string]$Text) {
  $line = '[{0}] {1}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $Text
  Write-Host $line
  [System.IO.File]::AppendAllText($LogFile, $line + "`r`n", (New-Object System.Text.UTF8Encoding($false)))
}

try {
  $cleanTitle = $Title.Trim()
  if (-not $cleanTitle) { throw 'Title is empty' }

  # File name: keep CJK / letters / digits, collapse everything else to '-'.
  $slug = [regex]::Replace($cleanTitle, '[^\w\u4e00-\u9fff-]+', '-')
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

  $dateStr = (Get-Date).ToString('yyyy-MM-dd HH:mm:ss')
  $safeTitle = '"' + ($cleanTitle -replace '"', '\"') + '"'
  $lines = @(
    '---',
    ('title: ' + $safeTitle),
    ('date: ' + $dateStr),
    'tags:',
    '  - note',
    'categories:',
    '  - uncategorized',
    '---',
    '',
    'Write the introduction here. Home page shows everything before the more tag.',
    '',
    '<!-- more -->',
    '',
    'Write the rest of the post here.',
    ''
  )
  [System.IO.File]::WriteAllText($file, ($lines -join "`r`n"), $Utf8Bom)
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
