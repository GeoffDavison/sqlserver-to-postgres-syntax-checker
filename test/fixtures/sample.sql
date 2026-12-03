-- Sample SQL Server script used by the tests and the README.
SET NOCOUNT ON;
GO

CREATE TABLE [dbo].[Orders] (
    [OrderId]    INT IDENTITY(1,1) NOT NULL,
    [CustomerName] NVARCHAR(100) NOT NULL,
    [IsActive]   BIT NOT NULL DEFAULT 1,
    [CreatedAt]  DATETIME NOT NULL DEFAULT GETDATE(),
    CONSTRAINT [PK_Orders] PRIMARY KEY CLUSTERED ([OrderId])
) ON [PRIMARY];

CREATE PROCEDURE dbo.FindOrders @name NVARCHAR(50)
AS
BEGIN
    SELECT TOP 10 o.OrderId, Total = SUM(o.Amount), ISNULL(o.Note, '') AS Note
    FROM dbo.Orders o WITH (NOLOCK)
    WHERE o.CustomerName = 'rice' AND o.CustomerName LIKE @name + '%'
    GROUP BY o.OrderId;

    UPDATE o SET Amount = Amount * 1.1
    FROM Orders o INNER JOIN Customers c ON c.Id = o.CustomerId;
END
