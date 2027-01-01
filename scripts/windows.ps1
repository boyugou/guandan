# Run on Windows after npm run build. Requires the .NET 4.8 targeting pack and the VS C# compiler.
param([switch] $TestZip)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
Set-StrictMode -Version Latest
$root = Split-Path $PSScriptRoot -Parent
Set-Location $root
$version = (Get-Content package.json -Raw | ConvertFrom-Json).version
if ($version -notmatch '^\d+\.\d+\.\d+$') { throw 'Use a release version in package.json.' }
if (!(Test-Path dist/index.html)) { throw 'Run npm run build first.' }
$build = Join-Path $root 'windows/build'
$work = Join-Path $build 'work'
$folder = Join-Path $work 'Guandan'
$zip = Join-Path $build 'guandan-windows-x64.zip'
$sdk = '1.0.4443.33'
$hash = 'a570cb0767db31c525040c4f889aa32cedbd71ff92d5fc2e0e98b85f9530d44b'
$package = Join-Path $build "WebView2-$sdk.zip"
if (Test-Path $work) { Remove-Item $work -Recurse -Force }
New-Item $folder -ItemType Directory -Force | Out-Null
if (!(Test-Path $package)) {
    $url = "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/$sdk/microsoft.web.webview2.$sdk.nupkg"
    Invoke-WebRequest -Uri $url -OutFile $package
}
if ((Get-FileHash $package -Algorithm SHA256).Hash -ne $hash) { throw 'Unexpected WebView2 SDK digest.' }
Expand-Archive $package "$work/sdk"
$libs = @('Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.WinForms.dll')
foreach ($name in $libs) { Copy-Item "$work/sdk/lib/net462/$name" $folder }
Copy-Item "$work/sdk/runtimes/win-x64/native/WebView2Loader.dll" $folder
Copy-Item "$work/sdk/LICENSE.txt" "$folder/WebView2-LICENSE.txt"
Copy-Item "$work/sdk/NOTICE.txt" "$folder/WebView2-NOTICE.txt"
Copy-Item LICENSE,NOTICE,THIRD_PARTY_NOTICES.md,THIRD_PARTY_NOTICES.en.md,PRIVACY.md,PRIVACY.en.md $folder
Copy-Item licenses "$folder/licenses" -Recurse
Copy-Item windows/Readme.txt $folder
New-Item "$folder/web" -ItemType Directory | Out-Null
Get-ChildItem dist -File | Where-Object {
    $_.Name -eq 'index.html' -or $_.Extension -in '.webmanifest','.png','.svg'
} | Copy-Item -Destination "$folder/web"
Copy-Item dist/assets "$folder/web/assets" -Recurse -Exclude '*.map', '*-phone-*'

# Encode the existing launcher artwork at the sizes used by Explorer and the taskbar.
Add-Type -AssemblyName System.Drawing
$source = [Drawing.Image]::FromFile("$root/art/icon-1024.png")
$sizes = @(16,24,32,48,64,128,256)
$icon = New-Object IO.BinaryWriter([IO.File]::Create("$work/app.ico"))
$icon.Write([uint16]0)
$icon.Write([uint16]1)
$icon.Write([uint16]$sizes.Count)
$offset = 6 + 16 * $sizes.Count
$payload = [IO.MemoryStream]::new()
foreach ($size in $sizes) {
    $bitmap = [Drawing.Bitmap]::new($source, $size, $size)
    $start = $payload.Position
    $bitmap.Save($payload, [Drawing.Imaging.ImageFormat]::Png)
    $bitmap.Dispose()
    $icon.Write([byte]($size % 256))
    $icon.Write([byte]($size % 256))
    $icon.Write([uint16]0)
    $icon.Write([uint16]1)
    $icon.Write([uint16]32)
    $icon.Write([uint32]($payload.Position - $start))
    $icon.Write([uint32]($offset + $start))
}
$icon.Write($payload.ToArray())
$icon.Dispose()
$source.Dispose()
$payload.Dispose()

$vs = & (Join-Path ([Environment]::GetFolderPath('ProgramFilesX86')) 'Microsoft Visual Studio/Installer/vswhere.exe') -latest -products '*' -requires Microsoft.Component.MSBuild -property installationPath
$csc = Join-Path $vs 'MSBuild/Current/Bin/Roslyn/csc.exe'
$fx = Join-Path ([Environment]::GetFolderPath('ProgramFilesX86')) 'Reference Assemblies/Microsoft/Framework/.NETFramework/v4.8'
$refs = @('mscorlib','System','System.Core','System.Drawing','System.Windows.Forms','System.Xml','System.Runtime.Serialization') |
    ForEach-Object { "/r:$fx/$_.dll" }
$refs += $libs | ForEach-Object { "/r:$folder/$_" }
Set-Content -Path "$work/version.cs" -Encoding UTF8 -Value ('[assembly:System.Reflection.AssemblyVersion("' + $version + '.0")]')
& $csc /nologo /noconfig /nostdlib+ /langversion:latest /target:winexe /platform:x64 /optimize+ /deterministic+ /codepage:65001 "/out:$folder/Guandan.exe" "/win32icon:$work/app.ico" "/win32manifest:$root/windows/app.manifest" @refs "$root/windows/Guandan.cs" "$work/version.cs"
if ($LASTEXITCODE -ne 0) { throw 'C# compilation failed.' }
Compress-Archive -Path $folder -DestinationPath $zip -Force
Get-FileHash $zip -Algorithm SHA256

if ($TestZip) {
    # Exercise the package in a new directory with spaces and non-ASCII characters.
    $test = Join-Path ([IO.Path]::GetTempPath()) "Guandan 下载 $([guid]::NewGuid())"
    Expand-Archive $zip $test
    $app = Join-Path $test 'Guandan'
    $original = $env:WEBVIEW2_USER_DATA_FOLDER
    $env:WEBVIEW2_USER_DATA_FOLDER = Join-Path $test 'Profile'
    try {
        $launch = Start-Process "$app/Guandan.exe" -PassThru
        try {
            if (!$launch.WaitForInputIdle(30000)) { throw 'The extracted app did not start.' }
            Start-Sleep -Seconds 8
            $launch.Refresh()
            if ($launch.HasExited -or !$launch.Responding -or $launch.MainWindowTitle -notin 'Guandan','掼蛋') {
                throw 'The game window did not respond.'
            }
            Write-Host "Opened $($launch.MainWindowTitle)"
        } finally {
            if (!$launch.HasExited) {
                $null = $launch.CloseMainWindow()
                if (!$launch.WaitForExit(10000)) { $launch.Kill() }
            }
        }
        $env:WEBVIEW2_USER_DATA_FOLDER = Join-Path $test 'PlayProfile'
        & $csc /nologo /noconfig /nostdlib+ /langversion:latest /target:exe /platform:x64 /codepage:65001 "/out:$app/Play.exe" @refs "$root/tests/windows/Play.cs"
        if ($LASTEXITCODE -ne 0) { throw 'Could not compile the Windows test.' }
        & "$app/Play.exe" $build
        if ($LASTEXITCODE -ne 0) { throw 'Offline play check failed.' }
    } finally {
        $env:WEBVIEW2_USER_DATA_FOLDER = $original
        Remove-Item $test -Recurse -Force -ErrorAction SilentlyContinue
    }
}
