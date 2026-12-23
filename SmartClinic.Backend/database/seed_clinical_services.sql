-- SmartClinic: giá mẫu phục vụ kiểm thử. Giữ nguyên dịch vụ đã có.
SET XACT_ABORT ON;
SET NOCOUNT ON;
IF DB_NAME() <> 'SmartClinic' THROW 50000, 'Expected SmartClinic database', 1;
BEGIN TRANSACTION;
DECLARE @catalog TABLE (
    Dept varchar(50), Code varchar(50) PRIMARY KEY, Name nvarchar(200), ServiceType varchar(30),
    Price int CHECK (Price BETWEEN 50000 AND 100000 AND Price % 10000 = 0)
);
INSERT @catalog VALUES
('NERVE','KB-TTK01',N'Khám chuyên khoa Tâm thần kinh','Consultation',90000),
('NERVE','KB-TTK02',N'Khám rối loạn giấc ngủ','Consultation',80000),
('NERVE','KB-TTK03',N'Khám đau đầu và chóng mặt','Consultation',80000),
('GENERAL','KB-NTQ',N'Khám nội tổng quát','Consultation',70000),
('GASTRO','KB-NTH',N'Khám nội tiêu hóa','Consultation',80000),
('SURGERY','KB-NGTH',N'Khám ngoại tiêu hóa','Consultation',90000),
('CARDIO','KB-TM',N'Khám tim mạch','Consultation',90000),
('RESP','KB-HH',N'Khám hô hấp','Consultation',80000),
('ENDO','KB-NT',N'Khám nội tiết','Consultation',80000),
('PEDIA','KB-NHI',N'Khám nhi khoa','Consultation',70000),
('ENT','KB-TMH',N'Khám tai mũi họng','Consultation',70000),
('DERM','KB-DL',N'Khám da liễu','Consultation',70000),
('LAB','XN-GLU',N'Định lượng glucose máu','Laboratory',50000),
('LAB','XN-UA',N'Tổng phân tích nước tiểu','Laboratory',60000),
('LAB','XN-CRE',N'Định lượng creatinin máu','Laboratory',50000),
('LAB','XN-ALT',N'Đo hoạt độ ALT','Laboratory',50000),
('LAB','XN-AST',N'Đo hoạt độ AST','Laboratory',50000),
('LAB','XN-CHOL',N'Định lượng cholesterol toàn phần','Laboratory',60000),
('LAB','XN-HBA1C',N'Định lượng HbA1c','Laboratory',90000),
('LAB','XN-CRP',N'Định lượng CRP','Laboratory',80000),
('IMAGING','SA-TG',N'Siêu âm tuyến giáp','Ultrasound',80000),
('IMAGING','SA-PM',N'Siêu âm phần mềm','Ultrasound',70000),
('IMAGING','SA-TN',N'Siêu âm hệ tiết niệu','Ultrasound',90000),
('IMAGING','HA-NG',N'Chụp X-quang ngực thẳng','Imaging',90000),
('IMAGING','HA-GOI',N'Chụp X-quang khớp gối','Imaging',80000),
('IMAGING','HA-CSC',N'Chụp X-quang cột sống cổ','Imaging',100000),
('ENDOSCOPY','NS-TT',N'Nội soi trực tràng','Endoscopy',100000),
('ENDOSCOPY','NS-TMH',N'Nội soi tai mũi họng','Endoscopy',90000),
('PATH','GPB-TB',N'Xét nghiệm tế bào học','Pathology',90000),
('PATH','GPB-MO',N'Xét nghiệm mô bệnh học','Pathology',100000);

IF EXISTS (SELECT 1 FROM @catalog c WHERE NOT EXISTS
    (SELECT 1 FROM dbo.Departments d WHERE d.Code=c.Dept AND d.IsActive=1))
    THROW 50001, 'Missing or inactive department', 1;

INSERT dbo.ClinicalServices(DepartmentId, Code, Name, ServiceType, Price, RequiresPayment, IsActive)
SELECT d.Id,c.Code,c.Name,c.ServiceType,c.Price,1,1
FROM @catalog c JOIN dbo.Departments d ON d.Code=c.Dept
WHERE NOT EXISTS (SELECT 1 FROM dbo.ClinicalServices s WITH (UPDLOCK,HOLDLOCK)
    WHERE s.Code=c.Code OR (s.DepartmentId=d.Id AND s.Name=c.Name));
SELECT @@ROWCOUNT AS Added;
COMMIT;
SELECT COUNT(*) AS Total, COUNT(DISTINCT DepartmentId) AS Departments,
    SUM(CASE WHEN Price IS NULL OR Price NOT BETWEEN 50000 AND 100000 OR Price % 10000 <> 0 THEN 1 ELSE 0 END) AS OutsideRange
FROM dbo.ClinicalServices;
SELECT s.Code,s.Name,s.Price FROM dbo.ClinicalServices s JOIN dbo.Departments d ON s.DepartmentId=d.Id WHERE d.Code='NERVE';
