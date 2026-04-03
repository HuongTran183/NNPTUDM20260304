var express = require("express");
var router = express.Router();
let mongoose = require("mongoose");
let { checkLogin } = require('../utils/authHandler');
let { uploadImage } = require('../utils/upload');
let messageController = require("../controllers/messages");

// GET "/" - Lấy tin nhắn cuối cùng của mỗi cuộc hội thoại
router.get("/", checkLogin, async function (req, res, next) {
    try {
        let currentUserId = new mongoose.Types.ObjectId(req.user._id);
        let messages = await messageController.GetLastMessages(currentUserId);
        res.send(messages);
    } catch (error) {
        res.status(500).send({ message: error.message });
    }
});

// GET "/:userID" - Lấy tất cả tin nhắn giữa user hiện tại và userID
router.get("/:userID", checkLogin, async function (req, res, next) {
    try {
        let currentUserId = req.user._id;
        let targetUserId = req.params.userID;
        
        if (!mongoose.Types.ObjectId.isValid(targetUserId)) {
            return res.status(400).send({ message: "userID khong hop le" });
        }
        
        let messages = await messageController.GetMessagesBetweenUsers(currentUserId, targetUserId);
        res.send(messages);
    } catch (error) {
        res.status(500).send({ message: error.message });
    }
});

// POST "/" - Gửi tin nhắn mới
router.post("/", checkLogin, uploadImage.single('file'), async function (req, res, next) {
    try {
        let currentUserId = req.user._id;
        let toUserId = req.body.to;
        
        if (!toUserId || !mongoose.Types.ObjectId.isValid(toUserId)) {
            return res.status(400).send({ message: "to (userID) khong hop le" });
        }
        
        let type, text;
        
        // Nếu có file upload thì type là "file", text là path đến file
        if (req.file) {
            type = "file";
            text = req.file.path;
        } else {
            // Nếu không có file thì type là "text", text là nội dung gửi
            if (!req.body.text) {
                return res.status(400).send({ message: "text khong duoc de trong" });
            }
            type = "text";
            text = req.body.text;
        }
        
        let newMessage = await messageController.CreateMessage(currentUserId, toUserId, type, text);
        res.send(newMessage);
    } catch (error) {
        res.status(500).send({ message: error.message });
    }
});

module.exports = router;
