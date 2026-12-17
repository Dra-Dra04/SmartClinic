param([string]$Server='DESKTOP-I03QOJG',[string]$SourceDatabase='SmartClinic',
    [Parameter(Mandatory)][string]$ApiDll)
$ErrorActionPreference='Stop'
if($SourceDatabase -notmatch '^[A-Za-z0-9_]+$'){throw 'Invalid source database'}
$database='SmartClinicSessionTest_'+[guid]::NewGuid().ToString('N')
$process=$null
function Sql([string]$query,[string]$db=$database){
    & sqlcmd -S $Server -E -C -d $db -b -Q $query | Out-Null
    if($LASTEXITCODE){throw 'SQL setup or assertion failed'}
}
function Api($path,$body,$status=200,$token='',$client='native'){
    $headers=@{'X-Session-Client'=$client}
    if($token){$headers.Authorization="Bearer $token"}
    $argsHttp=@{Uri="http://localhost:5387/api/auth/$path";Headers=$headers;SkipHttpErrorCheck=$true}
    if($null -ne $body){$argsHttp.Method='POST';$argsHttp.ContentType='application/json';$argsHttp.Body=$body|ConvertTo-Json -Compress}
    $response=Invoke-WebRequest @argsHttp
    if([int]$response.StatusCode -ne $status){throw "$path expected $status got $($response.StatusCode)"}
    if($response.Content){return $response.Content | ConvertFrom-Json}
}
try{
    Sql "CREATE DATABASE [$database]" 'master'
    foreach($table in 'Users','Specialties','DoctorProfiles','PatientProfiles','RefreshTokens'){
        Sql "SELECT TOP (0) * INTO dbo.[$table] FROM [$SourceDatabase].dbo.[$table]"
    }
    $migration=Join-Path $PSScriptRoot '../database/20261217_auth_sessions.sql'
    Sql (Get-Content -Raw $migration)
    Sql (Get-Content -Raw $migration)
    $env:ConnectionStrings__DefaultConnection="Server=$Server;Database=$database;Integrated Security=True;TrustServerCertificate=True"
    $env:Jwt__SigningKey=[guid]::NewGuid().ToString('N')+[guid]::NewGuid().ToString('N')
    $env:Jwt__Issuer='SessionTests';$env:Jwt__Audience='SessionTests'
    $env:ASPNETCORE_ENVIRONMENT='Development';$env:MobileDevelopment__AllowHttp='true'
    $env:ASPNETCORE_URLS='http://localhost:5387'
    $process=Start-Process dotnet -ArgumentList (Resolve-Path $ApiDll).Path -WindowStyle Hidden -PassThru
    for($i=0;$i -lt 40;$i++){
        try{$ready=Invoke-WebRequest http://localhost:5387/api/auth/me -SkipHttpErrorCheck -TimeoutSec 1;if($ready.StatusCode -eq 401){break}}catch{}
        Start-Sleep -Milliseconds 250
    }
    $email='sessions@example.test';$password=[guid]::NewGuid().ToString('N')
    $null=Api register @{email=$email;password=$password;confirmPassword=$password;phoneNumber='0901234567'} 201
    foreach($role in 'Patient','Doctor','Receptionist','Admin'){
        Sql "UPDATE dbo.Users SET Role='$role',IsActive=1 WHERE Email='$email'"
        $login=Api login @{email=$email;password=$password}
        $original=@{sessionId=$login.sessionId;refreshToken=$login.refreshToken}
        $null=Api activity @{} 200 $login.accessToken
        $next=Api refresh $original
        $null=Api refresh $original 401
        $rotated=@{sessionId=$next.sessionId;refreshToken=$next.refreshToken}
        $null=Api me $null 200 $next.accessToken
        $null=Api logout $rotated 204
        $null=Api me $null 401 $next.accessToken
        $null=Api refresh $rotated 401
    }
    foreach($column in 'IdleUntilUtc','ExpiresAt'){
        $login=Api login @{email=$email;password=$password}
        Sql "UPDATE dbo.RefreshTokens SET $column=DATEADD(second,-1,SYSUTCDATETIME()) WHERE Id='$($login.sessionId)'"
        $null=Api refresh @{sessionId=$login.sessionId;refreshToken=$login.refreshToken} 401
        $null=Api activity @{} 401 $login.accessToken
    }
    $credentials=@{email=$email;password=$password}
    $first=Api login $credentials
    $second=Api login $credentials
    $null=Api logout @{sessionId=$first.sessionId;refreshToken=$first.refreshToken} 204
    $null=Api me $null 200 $second.accessToken
    Sql "UPDATE dbo.Users SET SessionVersion=NEWID() WHERE Email='$email'"
    $null=Api refresh @{sessionId=$second.sessionId;refreshToken=$second.refreshToken} 401
    $null=Api me $null 401 $second.accessToken
    $web=Invoke-WebRequest http://localhost:5387/api/auth/login -Method POST -ContentType application/json -Body ($credentials|ConvertTo-Json)
    $webLogin=$web.Content|ConvertFrom-Json
    $cookie=$web.Headers['Set-Cookie'] -join ''
    if($webLogin.refreshToken -or $cookie -notmatch 'httponly' -or $cookie -notmatch 'secure'){throw 'Invalid browser cookie response'}
    $payload=@{sessionId=$webLogin.sessionId}|ConvertTo-Json
    $webRefresh=Invoke-WebRequest http://localhost:5387/api/auth/refresh -Method POST -ContentType application/json -Body $payload -Headers @{'X-Session-Client'='web';Cookie=$cookie.Split(';')[0]}
    if(($webRefresh.Content|ConvertFrom-Json).refreshToken){throw 'Refresh token exposed in browser JSON'}
    'PASS: all four roles, token rotation, logout, idle and absolute expiry'
}finally{
    if($process -and !$process.HasExited){Stop-Process -Id $process.Id -Force}
    Sql "IF DB_ID('$database') IS NOT NULL BEGIN ALTER DATABASE [$database] SET SINGLE_USER WITH ROLLBACK IMMEDIATE; DROP DATABASE [$database]; END" 'master'
}
