-- AlterTable
ALTER TABLE [dbo].[Ticket] ADD 
  [email] NVARCHAR(max),
  [phone] NVARCHAR(max),
  [dob] DATETIME2,
  [passport] NVARCHAR(max);
