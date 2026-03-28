const nodemailer = require("nodemailer");

// Create a transporter using Ethereal test credentials.
// For production, replace with your actual SMTP server details.
const transporter = nodemailer.createTransport({
    host: "sandbox.smtp.mailtrap.io",
    port: 2525,
    secure: false, // Use true for port 465, false for port 587/2525
    auth: {
        user: "b3fb88e49a70fd",
        pass: "007535cb9e8b15",
    },
});
//http://localhost:3000/api/v1/auth/resetpassword/a87edf6812f235e997c7b751422e6b2f5cd95aa994c55ebeeb931ca67214d645

// Send an email using async/await;
module.exports = {
    sendMail: async function (to,url) {
        return await transporter.sendMail({
            from: 'admin@hehehe.com',
            to: to,
            subject: "reset pass",
            text: "click vo day de doi pass", // Plain-text version of the message
            html: "click vo <a href="+url+">day</a> de doi pass", // HTML version of the message
        });
    },
    sendAccountPasswordMail: async function (to, username, password) {
        return await transporter.sendMail({
            from: 'admin@hehehe.com',
            to: to,
            subject: 'Thong tin tai khoan',
            text: `Tai khoan: ${username}\nMat khau tam thoi: ${password}\nVui long doi mat khau sau khi dang nhap.`,
            html: `<p>He thong da tao tai khoan cho ban.</p><p><strong>Username:</strong> ${username}</p><p><strong>Mat khau tam thoi:</strong> ${password}</p><p>Vui long doi mat khau sau khi dang nhap.</p>`,
        });
    }
}