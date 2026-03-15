# PowerShell script to create JSON files without BOM
param(
    [string]$Path,
    [object]$Data
)

function Create-JsonWithoutBom {
    param([string]$FilePath, [object]$JsonData)
    
    try {
        # Convert to JSON string
        $jsonString = $JsonData | ConvertTo-Json -Depth 10
        
        # Save without BOM using .NET method
        $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
        [System.IO.File]::WriteAllText($FilePath, $jsonString, $utf8NoBom)
        
        Write-Host "✅ Created JSON file without BOM: $FilePath" -ForegroundColor Green
        
        # Verify the file
        $bytes = [System.IO.File]::ReadAllBytes($FilePath)
        if ($bytes[0] -eq 0x5B) {  # 5B = '[' character
            Write-Host "✅ File starts with '[' - No BOM!" -ForegroundColor Green
        } else {
            Write-Host "⚠️  File may still have encoding issues" -ForegroundColor Yellow
        }
        
    } catch {
        Write-Host "❌ Error creating file: $($_.Exception.Message)" -ForegroundColor Red
    }
}

# If parameters provided, create the file
if ($Path -and $Data) {
    Create-JsonWithoutBom -FilePath $Path -JsonData $Data
} else {
    Write-Host "Usage: .\create-json.ps1 -Path 'path\to\file.json' -Data `$yourDataObject" -ForegroundColor Cyan
}