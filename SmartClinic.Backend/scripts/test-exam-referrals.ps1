param([string]$Server='DESKTOP-I03QOJG',[string]$SourceDatabase='SmartClinic',[string]$ApiPath='SmartClinic.Backend/SmartClinic.API/bin/Debug/net8.0/SmartClinic.API.dll')
$ErrorActionPreference='Stop'
$root=Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$testDb='SmartClinicReferralTest_'+[guid]::NewGuid().ToString('N')
if($SourceDatabase -notmatch '^[A-Za-z0-9_]+$'){throw 'Invalid source database name'}
$out=Join-Path ([System.IO.Path]::GetTempPath()) $testDb
New-Item -ItemType Directory -Force $out | Out-Null
function Sql([string]$query,[string]$database='master') {
 $result=& sqlcmd -S $Server -E -C -d $database -l 5 -b -Q $query 2>&1
 if($LASTEXITCODE -ne 0){throw ($result -join "`n")}
}
function Encode([byte[]]$bytes){[Convert]::ToBase64String($bytes).TrimEnd('=').Replace('+','-').Replace('/','_')}
$key=[guid]::NewGuid().ToString('N')+[guid]::NewGuid().ToString('N')
function Token([string]$id,[string]$role){
 $header=Encode ([Text.Encoding]::UTF8.GetBytes('{"alg":"HS256","typ":"JWT"}'))
 $payload=Encode ([Text.Encoding]::UTF8.GetBytes((@{sub=$id;role=$role;iss='ClinicTest';aud='ClinicTest';exp=[DateTimeOffset]::UtcNow.AddMinutes(10).ToUnixTimeSeconds()}|ConvertTo-Json -Compress)))
 $hmac=[Security.Cryptography.HMACSHA256]::new([Text.Encoding]::UTF8.GetBytes($key))
 try{$signature=Encode ($hmac.ComputeHash([Text.Encoding]::UTF8.GetBytes("$header.$payload")))}finally{$hmac.Dispose()}
 "$header.$payload.$signature"
}
$admin='11111111-1111-1111-1111-111111111111';$doctor='22222222-2222-2222-2222-222222222222';$patient='33333333-3333-3333-3333-333333333333';$other='44444444-4444-4444-4444-444444444444'
$process=$null;$count=0
function Call([string]$method,[string]$path,[int]$status,[object]$body=$null,[string]$token=''){
 $route=if($path.StartsWith('/')){$path}else{"/clinic/$path"}
 $params=@{Uri="http://localhost:5378/api$route";Method=$method;SkipHttpErrorCheck=$true;TimeoutSec=20}
 if($token){$params.Headers=@{Authorization="Bearer $token"}}
 if($null-ne$body){$params.ContentType='application/json';$params.Body=$body|ConvertTo-Json -Depth 10 -Compress}
 $response=Invoke-WebRequest @params
 $content=if($response.Content -is [byte[]]){[Text.Encoding]::UTF8.GetString($response.Content)}else{$response.Content}
 if([int]$response.StatusCode -ne $status){throw "$method $path expected $status got $($response.StatusCode): $content"}
 $script:count++;if($content){return ConvertFrom-Json -InputObject $content -NoEnumerate}
}
try{
 Sql "CREATE DATABASE [$testDb]"
 foreach($table in @('Users','PatientProfiles','Specialties','Departments','DoctorDepartments','Appointments')){Sql "SELECT TOP(0) * INTO dbo.[$table] FROM [$SourceDatabase].dbo.[$table]" $testDb}
 Sql "SELECT TOP(0) UserId,SpecialtyId,Bio,ConsultationFee INTO dbo.DoctorProfiles FROM [$SourceDatabase].dbo.DoctorProfiles" $testDb
 Sql @"
 ALTER TABLE dbo.DoctorProfiles ADD PRIMARY KEY(UserId);
 ALTER TABLE dbo.Departments ADD PRIMARY KEY(Id);
 CREATE TABLE dbo.TimeSlots (Id uniqueidentifier NOT NULL PRIMARY KEY,DoctorId uniqueidentifier NOT NULL,StartTime datetime NOT NULL,EndTime datetime NOT NULL,IsBooked bit NULL,RowVersion rowversion NOT NULL);
 SET IDENTITY_INSERT dbo.Specialties ON;
 INSERT dbo.Specialties(Id,Name,WorkspaceType,IsActive) VALUES(1,N'Test Specialty','Consultation',1);
 SET IDENTITY_INSERT dbo.Specialties OFF;
 INSERT dbo.Users(Id,Email,PasswordHash,Role,PhoneNumber,IsActive) VALUES
 ('$admin','admin@clinic.test','unused','Admin','0900000000',1),('$doctor','doctor@clinic.test','unused','Doctor','0900000001',1),
 ('$patient','patient@clinic.test','unused','Patient','0900000002',1),('$other','other@clinic.test','unused','Patient','0900000003',1);
 INSERT dbo.DoctorProfiles(UserId,SpecialtyId) VALUES('$doctor',1);
 INSERT dbo.PatientProfiles(UserId,FullName,DOB,Address,Gender,IdentityCard) VALUES('$patient',N'Test Patient','2000-01-01',N'Test Address',N'Nam','012345678901'),('$other',N'Other Patient','2000-01-01',N'Test Address',N'Nam','012345678902');
"@ $testDb
 & sqlcmd -S $Server -E -C -d $testDb -b -i (Join-Path $root 'SmartClinic.Backend/database/20261119_doctor_management.sql') | Out-Null
 if($LASTEXITCODE-ne 0){throw 'Migration failed'}
 & sqlcmd -S $Server -E -C -d $testDb -b -i (Join-Path $root 'SmartClinic.Backend/database/20261119_doctor_management.sql') | Out-Null
 if($LASTEXITCODE-ne 0){throw 'Migration rerun failed'}
 $env:ASPNETCORE_ENVIRONMENT='Development';$env:MobileDevelopment__AllowHttp='true';$env:ASPNETCORE_URLS='http://localhost:5378'
 $env:Jwt__SigningKey=$key;$env:Jwt__Issuer='ClinicTest';$env:Jwt__Audience='ClinicTest'
 $env:ConnectionStrings__DefaultConnection="Server=$Server;Database=$testDb;Integrated Security=True;TrustServerCertificate=True"
 $process=Start-Process dotnet -ArgumentList (Join-Path $root $ApiPath) -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $out 'server.log') -RedirectStandardError (Join-Path $out 'error.log')
 for($i=0;$i-lt 40;$i++){try{Invoke-WebRequest http://localhost:5378/api/clinic/departments -TimeoutSec 1|Out-Null;break}catch{Start-Sleep -Milliseconds 250}}
 $svc=[guid]::NewGuid();$visit=[guid]::NewGuid();$slot=[guid]::NewGuid();$shift=[guid]::NewGuid()
 Sql @"
 ALTER TABLE dbo.Appointments ADD PRIMARY KEY(Id);
 SELECT TOP(0) * INTO dbo.MedicalRecords FROM [$SourceDatabase].dbo.MedicalRecords;
 SET IDENTITY_INSERT dbo.Specialties ON;
 INSERT dbo.Specialties(Id,Name,WorkspaceType,IsActive) VALUES(2,'Imaging','ClinicalService',1);
 SET IDENTITY_INSERT dbo.Specialties OFF;
 SET IDENTITY_INSERT dbo.Departments ON;
 INSERT dbo.Departments(Id,Code,Name,IsActive,CreatedAtUtc) VALUES(1,'MAIN','Main',1,GETUTCDATE()),(2,'IMG','Imaging',1,GETUTCDATE());
 SET IDENTITY_INSERT dbo.Departments OFF;
 SELECT TOP(0) * INTO dbo.ClinicalServices FROM [$SourceDatabase].dbo.ClinicalServices;
 ALTER TABLE dbo.ClinicalServices ADD PRIMARY KEY(Id);
 ALTER TABLE dbo.ClinicalServices ADD UNIQUE(Code);
 ALTER TABLE dbo.ClinicalServices ADD DEFAULT SYSUTCDATETIME() FOR CreatedAtUtc;
 INSERT dbo.Users(Id,Email,PasswordHash,Role,PhoneNumber,IsActive,FullName) VALUES('$svc','service@test.local','unused','Doctor','0999999999',1,'Doctor A');
 UPDATE dbo.DoctorProfiles SET PrimaryDepartmentId=1 WHERE UserId='$doctor';
 INSERT dbo.DoctorProfiles(UserId,SpecialtyId,PrimaryDepartmentId) VALUES('$svc',2,2);
 INSERT dbo.DoctorSchedules(Id,DoctorId,StartTime,EndTime,SlotMinutes,Room) VALUES('$shift','$doctor',DATEADD(hour,-1,GETUTCDATE()),DATEADD(hour,1,GETUTCDATE()),15,'102');
 INSERT dbo.TimeSlots(Id,DoctorId,StartTime,EndTime,IsBooked,ScheduleId) VALUES('$slot','$doctor',DATEADD(hour,2,CAST(CAST(GETUTCDATE() AS date) AS datetime)),DATEADD(minute,135,CAST(CAST(GETUTCDATE() AS date) AS datetime)),1,'$shift');
 INSERT dbo.Appointments(Id,PatientId,TimeSlotId,Status,PaymentStatus) VALUES('$visit','$patient','$slot','CheckedIn','Unpaid');
"@ $testDb
 & sqlcmd -S $Server -E -C -d $testDb -b -i (Join-Path $root 'SmartClinic.Backend/database/20261209_exam_referrals.sql')
 if($LASTEXITCODE){throw 'Referral migration failed'}
 & sqlcmd -S $Server -E -C -d $testDb -b -i (Join-Path $root 'SmartClinic.Backend/database/20261223_referral_files.sql')
 if($LASTEXITCODE){throw 'File table migration failed'}
 $dt=Token $doctor Doctor;$st=Token $svc Doctor;$pt=Token $patient Patient;$ot=Token $other Patient
 $path="referrals/visits/$visit";$one=[guid]::NewGuid().ToString();$two=[guid]::NewGuid().ToString()
 $notes="doctor/visits/$visit"
 Call PUT "$notes/draft" 409 @{history='Before'} $dt | Out-Null
 Call PUT "$notes/start" 409 $null $st | Out-Null
 Call PUT "$notes/start" 204 $null $dt
 Call PUT "$notes/start" 204 $null $dt
 Call PUT "$notes/draft" 404 @{history='Other'} $st | Out-Null
 Call PUT "$notes/draft" 400 @{spo2=101} $dt | Out-Null
 $draft=Call PUT "$notes/draft" 200 @{history='Initial';weightKg=65;heightCm=170} $dt
 $rev=($draft.clinicalNotes | ConvertFrom-Json).revision
 Call PUT "$notes/draft" 409 @{history='Stale'} $dt | Out-Null
 Call PUT "$notes/conclusion" 400 @{revision=$rev} $dt | Out-Null
 $read=Call GET 'doctor/visits' 200 $null $dt
 if($read[0].status -ne 'InProgress' -or ($read[0].records[0].clinicalNotes|ConvertFrom-Json).weightKg -ne 65){throw 'Missing draft'}
 $at=Token $admin Admin
 $catalog='/admin/clinical-services'
 $item=@{code='HA001';name='X-ray';serviceType='Imaging';departmentId=2;price=150000;requiresPayment=$true;isActive=$true}
 Call POST $catalog 403 $item $pt
 $first=Call POST $catalog 200 $item $at
 Call POST $catalog 409 $item $at | Out-Null
 $item.code='XN001';$item.name='Lab';$item.serviceType='Laboratory'
 $second=Call POST $catalog 200 $item $at
 $url="$catalog/$($first.id)"
 Call PATCH "$url/price" 400 @{price=-1;requiresPayment=$true} $at | Out-Null
 Call PATCH "$url/price" 204 @{price=123000;requiresPayment=$true} $at
 $list=Call GET "$catalog`?serviceType=Imaging&pageSize=1" 200 $null $at
 if($list.total -ne 1 -or $list.items[0].price -ne 123000){throw 'Incorrect admin price or filter'}
 Call GET "$catalog/summary" 200 $null $at | Out-Null
 Call GET "$catalog/suggest-code?serviceType=Laboratory" 200 $null $at | Out-Null
 Call PATCH "$url/status" 204 @{isActive=$false} $at
 $public=Call GET '/clinical-services' 200
 if($public.Count -ne 1 -or $public[0].code -ne 'XN001'){throw 'Inactive service exposed'}
 $body=@{id=$one;departmentId=2;serviceId=$first.id;service='X-ray'}
 Call POST $path 409 $body $dt | Out-Null
 Call PATCH "$url/status" 204 @{isActive=$true} $at
 Call POST $path 409 @{id=$one;departmentId=2;serviceId=$first.id;service='Wrong'} $dt | Out-Null
 Call POST $path 204 $body $dt
 Call POST $path 204 $body $dt
 Call POST $path 204 @{id=$two;departmentId=2;serviceId=$second.id;service='Lab'} $dt
 $nextVisit=[guid]::NewGuid();$nextSlot=[guid]::NewGuid()
 Sql @"
 INSERT dbo.TimeSlots(Id,DoctorId,StartTime,EndTime,IsBooked,ScheduleId)
 SELECT '$nextSlot',DoctorId,DATEADD(minute,15,StartTime),DATEADD(minute,15,EndTime),1,ScheduleId FROM dbo.TimeSlots WHERE Id='$slot';
 INSERT dbo.Appointments(Id,PatientId,TimeSlotId,Status,PaymentStatus) VALUES('$nextVisit','$other','$nextSlot','CheckedIn','Unpaid');
"@ $testDb
 $secondVisit="doctor/visits/$nextVisit"
 Call PUT "$secondVisit/start" 409 $null $dt | Out-Null
 $pending=Call GET referrals/inbox 200 $null $st
 if($pending.Count){throw 'Referral released before dispatch'}
 Call PUT "$notes/dispatch" 204 $null $dt
 $route=Call GET $path 200 $null $pt
 if($route.nextId -ne $one -or $route.instruction -notmatch 'X-ray'){throw 'Wrong initial destination'}
 Call PUT "$secondVisit/start" 204 $null $dt
 Call PUT "$notes/return" 409 $null $dt | Out-Null
 Call GET $path 404 $null $ot
 $j=Call GET $path 200 $null $pt
 if($j.steps.Count -ne 2 -or $j.steps[0].room){throw 'Invalid unclaimed itinerary'}
 Call PUT "referrals/$one/accept" 409 $null $st
 $localNow=[DateTimeOffset]::UtcNow.ToOffset([TimeSpan]::FromHours(7))
 $dayIndex=([int]$localNow.DayOfWeek+6)%7
 $minute=$localNow.Hour*60+$localNow.Minute
 if(($minute -ge 510 -and $minute -lt 690) -or ($minute -ge 810 -and $minute -lt 1050)){
   $shiftIndex=2*$dayIndex+[int]($minute -ge 810)
   $weekly=@{doctorId=$svc;room='102';slotMinutes=15;monday=$localNow.AddDays(-$dayIndex).ToString('yyyy-MM-dd');weeks=1;shifts=@($shiftIndex)}
   Call POST 'admin/schedules/weekly' 200 $weekly $at | Out-Null
   Call POST 'admin/schedules/weekly' 409 $weekly $at | Out-Null
 }else{
   Sql "INSERT dbo.DoctorSchedules(Id,DoctorId,StartTime,EndTime,SlotMinutes,Room) VALUES(NEWID(),'$svc',DATEADD(hour,-1,GETUTCDATE()),DATEADD(hour,1,GETUTCDATE()),15,'102')" $testDb
 }
 $inbox=Call GET referrals/inbox 200 $null $st
 if($inbox.Count -ne 2){throw 'Missing inbox entries'}
 Call PUT "referrals/$two/accept" 204 $null $st
 $route=Call GET $path 200 $null $pt
 if($route.nextId -ne $one -or $route.instruction -match 'Lab'){throw 'Out-of-order room directions'}
 Call PUT "referrals/$one/accept" 204 $null $st
 Call PUT "referrals/$one/accept" 409 $null $st
 Call PUT "referrals/$two/perform" 409 $null $st
 $j=Call GET $path 200 $null $pt
 if($j.steps[0].room -ne '102' -or $j.steps[0].assigneeName -ne 'Doctor A' -or $j.instruction -notmatch 'X-ray'){throw 'Missing room snapshot'}
 Call PUT "referrals/$one/perform" 204 $null $st
 $j=Call GET $path 200 $null $pt
 if($j.instruction -notmatch 'Lab'){throw 'No next destination'}
 Call PUT "referrals/$two/perform" 204 $null $st
 $route=Call GET $path 200 $null $pt
 if($route.nextId -or $route.reported -ne 0 -or $route.instruction -notmatch 'Main'){throw 'Wrong waiting area'}
 $body=@{diagnosis='Test';history='Test';findings='Test';revision=$rev;advice='Advice';pulse=80}
 $newDraft=Call PUT "$notes/draft" 200 $body $dt
 $body.revision=($newDraft.clinicalNotes|ConvertFrom-Json).revision
 Call PUT "doctor/visits/$visit/conclusion" 409 $body $dt
 foreach($id in @($one,$two)){Call PUT "referrals/$id/report" 204 @{result='Reviewed'} $st}
 $j=Call GET $path 200 $null $dt
 if($j.steps[0].result -ne 'Reviewed' -or $j.instruction -notmatch 'Main'){throw 'Missing result or return instruction'}
 $j=Call GET $path 200 $null $pt
 if($j.reported -ne 2 -or $j.steps[0].result){throw 'Unexpected patient data'}
 Call PUT "$notes/return" 204 $null $dt
 $route=Call GET $path 200 $null $pt
 if($route.status -ne 'WaitingReturn' -or $route.instruction -notmatch 'Main'){throw 'Return not visible'}
 Call PUT "$notes/resume" 409 $null $dt | Out-Null
 Call PUT "$secondVisit/conclusion" 200 @{diagnosis='Other';findings='Other'} $dt | Out-Null
 Call PUT "$notes/resume" 204 $null $dt
 $route=Call GET $path 200 $null $pt
 if($route.status -ne 'Resumed' -or $route.instruction -notmatch 'Main'){throw 'Resume not visible'}
 $three=[guid]::NewGuid().ToString()
 Call POST $path 204 @{id=$three;departmentId=2;serviceId=$second.id;service='Lab'} $dt
 Call PUT "$notes/dispatch" 204 $null $dt
 $route=Call GET $path 200 $null $pt
 if($route.nextId -ne $three -or $route.reported -ne 2){throw 'Incorrect repeat journey'}
 Call PUT "referrals/$three/accept" 204 $null $st
 Call PUT "referrals/$three/perform" 204 $null $st
 $uploadUrl="http://localhost:5378/api/clinic/referrals/$three/report"
 $png=Join-Path $out 'image.png'
 $pdf=Join-Path $out 'report.pdf'
 [IO.File]::WriteAllBytes($png,[Convert]::FromBase64String('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII='))
 Set-Content $pdf 'invalid'
 $headers=@{Authorization="Bearer $st"}
 $bad=Invoke-WebRequest $uploadUrl -Method Post -Headers $headers -Form @{files=(Get-Item $pdf)} -SkipHttpErrorCheck
 if($bad.StatusCode -ne 400){throw 'Invalid file accepted'}
 Set-Content $pdf '%PDF-1.4 test'
 $word=Join-Path $out 'report.docx'
 $zip=[IO.Compression.ZipFile]::Open($word,[IO.Compression.ZipArchiveMode]::Create)
 try{
   foreach($entry in @('[Content_Types].xml','word/document.xml')){
     $writer=[IO.StreamWriter]::new($zip.CreateEntry($entry).Open())
     try{$writer.Write('<test/>')}finally{$writer.Dispose()}
   }
 }finally{$zip.Dispose()}
 $form=@{files=@((Get-Item $png),(Get-Item $pdf),(Get-Item $word));findings='Again';conclusion='Reviewed'}
 $sent=Invoke-WebRequest $uploadUrl -Method Post -Headers $headers -Form $form
 if($sent.StatusCode -ne 204){throw 'Upload failed'}
 $journey=Call GET $path 200 $null $dt
 if($journey.steps[2].files.Count -ne 3 -or $journey.steps[2].result -notmatch 'Reviewed'){throw 'Missing files'}
 $day=([DateTime]::UtcNow).ToString('yyyy-MM-dd')
 $archive=Call GET "referrals/inbox?reportedDate=$day" 200 $null $st
 if(($archive | Where-Object id -eq $three).files.Count -ne 3){throw 'Missing files in reported inbox'}
 $fileId=$journey.steps[2].files[0].id
 Call GET "referrals/files/$fileId" 403 $null $pt | Out-Null
 $download=Invoke-WebRequest "http://localhost:5378/api/clinic/referrals/files/$fileId" -Headers @{Authorization="Bearer $dt"}
 if($download.RawContentLength -ne $journey.steps[2].files[0].size){throw 'File mismatch'}
 $privacy=Call GET $path 200 $null $pt
 if($privacy.steps[2].files.Count){throw 'Attachment exposed'}
 Call PUT "referrals/$three/report" 409 @{result='Duplicate'} $st | Out-Null
 Call PUT "$notes/return" 204 $null $dt
 Call PUT "$notes/resume" 204 $null $dt
 $record=Call PUT "$notes/conclusion" 200 $body $dt
 Call PUT "$notes/draft" 409 $body $dt | Out-Null
 Call PUT "$notes/conclusion" 409 $body $dt | Out-Null
 $read=Call GET 'doctor/visits' 200 $null $dt
 $read=@($read|Where-Object id -eq $visit)
 $final=$read[0].records[0].clinicalNotes|ConvertFrom-Json
 if($read[0].status -ne 'Completed' -or $read[0].records.Count -ne 1 -or $final.draft -or $final.advice -ne 'Advice'){throw 'Invalid final record'}
 Call GET "$notes/history" 404 $null $st | Out-Null
 Call GET "$notes/history" 403 $null $pt | Out-Null
 $past=Call GET "$notes/history" 200 $null $dt
 if($past.Count){throw 'Unexpected patient history'}
 $later=[guid]::NewGuid()
 $laterSlot=[guid]::NewGuid()
 Sql @"
 INSERT dbo.TimeSlots(Id,DoctorId,StartTime,EndTime,IsBooked,ScheduleId)
 SELECT '$laterSlot',DoctorId,DATEADD(day,1,StartTime),DATEADD(day,1,EndTime),1,ScheduleId FROM dbo.TimeSlots WHERE Id='$slot';
 INSERT dbo.Appointments(Id,PatientId,TimeSlotId,Status,PaymentStatus) VALUES('$later','$patient','$laterSlot','CheckedIn','Unpaid');
"@ $testDb
 $past=Call GET "doctor/visits/$later/history" 200 $null $dt
 if($past.Count -ne 1 -or $past[0].records[0].diagnosis -ne 'Test' -or $past[0].results.Count -ne 3){throw 'History mismatch'}
 if(($past[0].results | Where-Object {$_.files.Count -eq 3}).files.Count -ne 3){throw 'Files missing from patient history'}
 "PASS: $count referral API checks"
}finally{
 if($process -and !$process.HasExited){Stop-Process -Id $process.Id -Force}
 Sql "IF DB_ID('$testDb') IS NOT NULL BEGIN ALTER DATABASE [$testDb] SET SINGLE_USER WITH ROLLBACK IMMEDIATE; DROP DATABASE [$testDb]; END"
 foreach($name in @('ASPNETCORE_ENVIRONMENT','MobileDevelopment__AllowHttp','ASPNETCORE_URLS','Jwt__SigningKey','Jwt__Issuer','Jwt__Audience','ConnectionStrings__DefaultConnection')){Remove-Item -LiteralPath "Env:$name" -ErrorAction SilentlyContinue}
}




