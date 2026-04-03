let messageModel = require('../schemas/messages');

module.exports = {
    // Lấy tất cả tin nhắn giữa 2 user
    GetMessagesBetweenUsers: async function (currentUserId, targetUserId) {
        return await messageModel.find({
            $or: [
                { from: currentUserId, to: targetUserId },
                { from: targetUserId, to: currentUserId }
            ]
        })
        .populate('from', 'username fullName avatarUrl')
        .populate('to', 'username fullName avatarUrl')
        .sort({ createdAt: 1 });
    },

    // Tạo tin nhắn mới
    CreateMessage: async function (fromUserId, toUserId, type, text) {
        let newMessage = new messageModel({
            from: fromUserId,
            to: toUserId,
            messageContent: {
                type: type,
                text: text
            }
        });
        await newMessage.save();
        return await messageModel.findById(newMessage._id)
            .populate('from', 'username fullName avatarUrl')
            .populate('to', 'username fullName avatarUrl');
    },

    // Lấy tin nhắn cuối cùng của mỗi cuộc hội thoại
    GetLastMessages: async function (currentUserId) {
        return await messageModel.aggregate([
            {
                $match: {
                    $or: [
                        { from: currentUserId },
                        { to: currentUserId }
                    ]
                }
            },
            {
                $sort: { createdAt: -1 }
            },
            {
                $group: {
                    _id: {
                        $cond: [
                            { $eq: ["$from", currentUserId] },
                            "$to",
                            "$from"
                        ]
                    },
                    lastMessage: { $first: "$$ROOT" }
                }
            },
            {
                $replaceRoot: { newRoot: "$lastMessage" }
            },
            {
                $lookup: {
                    from: "users",
                    localField: "from",
                    foreignField: "_id",
                    as: "from"
                }
            },
            {
                $lookup: {
                    from: "users",
                    localField: "to",
                    foreignField: "_id",
                    as: "to"
                }
            },
            {
                $unwind: "$from"
            },
            {
                $unwind: "$to"
            },
            {
                $project: {
                    _id: 1,
                    messageContent: 1,
                    createdAt: 1,
                    updatedAt: 1,
                    "from._id": 1,
                    "from.username": 1,
                    "from.fullName": 1,
                    "from.avatarUrl": 1,
                    "to._id": 1,
                    "to.username": 1,
                    "to.fullName": 1,
                    "to.avatarUrl": 1
                }
            },
            {
                $sort: { createdAt: -1 }
            }
        ]);
    }
};
