var express = require("express");
var router = express.Router();
let { uploadImage, uploadExcel } = require('../utils/upload')
let path = require('path')
let exceljs = require('exceljs')
let categoryModel = require('../schemas/categories');
let productModel = require('../schemas/products')
let inventoryModel = require('../schemas/inventories')
let userModel = require('../schemas/users')
let roleModel = require('../schemas/roles')
let mongoose = require('mongoose')
let slugify = require('slugify')
let crypto = require('crypto')
let { sendAccountPasswordMail } = require('../utils/senMailHandler')

function normalizeCellValue(value) {
    if (value === null || value === undefined) {
        return ''
    }
    if (typeof value === 'object') {
        if (value.text) {
            return String(value.text).trim()
        }
        if (value.result) {
            return String(value.result).trim()
        }
    }
    return String(value).trim()
}

function generateRandomPassword(length) {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
    const bytes = crypto.randomBytes(length)
    let password = ''
    for (let i = 0; i < length; i++) {
        password += chars[bytes[i] % chars.length]
    }
    return password
}

router.post('/one_file', uploadImage.single('file'), function (req, res, next) {
    if (!req.file) {
        res.status(404).send({
            message: "file khong duoc de trong"
        })
        return
    }
    res.send({
        filename: req.file.filename,
        path: req.file.path,
        size: req.file.size
    })
})
router.post('/multiple_file', uploadImage.array('files'), function (req, res, next) {
    if (!req.files) {
        res.status(404).send({
            message: "file khong duoc de trong"
        })
        return
    }
    res.send(req.files.map(f => {
        return {
            filename: f.filename,
            path: f.path,
            size: f.size
        }
    }))
})
router.get('/:filename', function (req, res, next) {
    let pathFile = path.join(__dirname, "../uploads", req.params.filename);
    res.sendFile(pathFile)
})
router.post('/excel', uploadExcel.single('file'), async function (req, res, next) {
    //workbook->worksheet->row/column->cell
    let workbook = new exceljs.Workbook();
    let pathFile = path.join(__dirname, "../uploads", req.file.filename);
    await workbook.xlsx.readFile(pathFile)
    let worksheet = workbook.worksheets[0];
    let result = [];
    let categories = await categoryModel.find({});
    let categoriesMap = new Map();
    for (const category of categories) {
        categoriesMap.set(category.name, category._id)
    }
    let products = await productModel.find({});
    let getTitle = products.map(p => p.title);
    let getSku = products.map(p => p.sku)
    for (let row = 2; row <= worksheet.rowCount; row++) {
        let rowErrors = [];
        const cells = worksheet.getRow(row);
        let sku = cells.getCell(1).value;
        let title = cells.getCell(2).value;
        let category = cells.getCell(3).value;//hop le
        let price = Number.parseInt(cells.getCell(4).value);
        let stock = Number.parseInt(cells.getCell(5).value);
        if (price < 0 || isNaN(price)) {
            rowErrors.push("price phai so duong")
        }
        if (stock < 0 || isNaN(stock)) {
            rowErrors.push("stock phai so duong")
        }
        if (!categoriesMap.has(category)) {
            rowErrors.push('category khong hop le')
        }
        if (getTitle.includes(title)) {
            rowErrors.push('title da ton tai')
        }
        if (getSku.includes(sku)) {
            rowErrors.push('sku da ton tai')
        }
        if (rowErrors.length > 0) {
            result.push(rowErrors);
            continue;
        }
        let session = await mongoose.startSession();
        session.startTransaction()
        try {
            let newObj = new productModel({
                sku:sku,
                title: title,
                slug: slugify(title, {
                    replacement: '-', lower: true, locale: 'vi',
                }),
                price: price,
                description: title,
                category: categoriesMap.get(category)
            })
            await newObj.save({ session })
            let newInventory = new inventoryModel({
                product: newObj._id,
                stock: stock
            })
            await newInventory.save({ session })
            await session.commitTransaction();
            await session.endSession()
            await newInventory.populate('product')
            getSku.push(sku);
            getTitle.push(title)
            result.push(newInventory);
        } catch (error) {
            await session.abortTransaction();
            await session.endSession()
            result.push(error.message);
        }
        //khong co loi
    }
    res.send(result)
})

router.post('/users', uploadExcel.single('file'), async function (req, res, next) {
    if (!req.file) {
        return res.status(400).send({ message: 'file khong duoc de trong' })
    }

    let workbook = new exceljs.Workbook();
    let pathFile = path.join(__dirname, '../uploads', req.file.filename)
    let fileExt = path.extname(req.file.originalname || '').toLowerCase()
    if (fileExt === '.csv') {
        await workbook.csv.readFile(pathFile)
    } else {
        await workbook.xlsx.readFile(pathFile)
    }

    let worksheet = workbook.getWorksheet('Sheet1') || workbook.worksheets[0]
    if (!worksheet || worksheet.rowCount < 2) {
        return res.status(400).send({ message: 'file khong co du lieu hop le' })
    }

    let usernameColumn = 1
    let emailColumn = 2
    let headerCells = worksheet.getRow(1)
    for (let col = 1; col <= headerCells.cellCount; col++) {
        const headerValue = normalizeCellValue(headerCells.getCell(col).value).toLowerCase()
        if (headerValue === 'username') {
            usernameColumn = col
        }
        if (headerValue === 'email') {
            emailColumn = col
        }
    }

    let userRole = await roleModel.findOne({
        name: { $regex: /^user$/i },
        isDeleted: false
    })

    if (!userRole) {
        return res.status(400).send({ message: "khong tim thay role 'user'" })
    }

    const resendIfExists = String(req.query.resendIfExists || '').toLowerCase() === 'true'
    const existingUsers = await userModel.find({ isDeleted: false }).select('username email password role status')
    const existingUsernameSet = new Set(existingUsers.map(item => item.username))
    const existingEmailSet = new Set(existingUsers.map(item => String(item.email).toLowerCase()))
    const existingByUsername = new Map(existingUsers.map(item => [item.username, item]))
    const existingByEmail = new Map(existingUsers.map(item => [String(item.email).toLowerCase(), item]))
    const seenUsername = new Set()
    const seenEmail = new Set()
    const result = []
    let successCount = 0
    let failedCount = 0

    for (let row = 2; row <= worksheet.rowCount; row++) {
        const rowCells = worksheet.getRow(row)
        const username = normalizeCellValue(rowCells.getCell(usernameColumn).value)
        const email = normalizeCellValue(rowCells.getCell(emailColumn).value).toLowerCase()

        if (!username && !email) {
            continue
        }

        const rowReport = {
            row,
            username,
            email,
            status: 'failed',
            message: ''
        }

        if (!username || !email) {
            rowReport.message = 'thieu username hoac email'
            failedCount++
            result.push(rowReport)
            continue
        }

        const emailPattern = /^\S+@\S+\.\S+$/
        if (!emailPattern.test(email)) {
            rowReport.message = 'email sai dinh dang'
            failedCount++
            result.push(rowReport)
            continue
        }

        const duplicatedInFile = seenUsername.has(username) || seenEmail.has(email)
        const existedByUsername = existingByUsername.get(username)
        const existedByEmail = existingByEmail.get(email)

        if (duplicatedInFile || existedByUsername || existedByEmail) {
            if (!resendIfExists || duplicatedInFile) {
                rowReport.message = 'username hoac email da ton tai'
                failedCount++
                result.push(rowReport)
                continue
            }

            if (existedByUsername && existedByEmail && String(existedByUsername._id) !== String(existedByEmail._id)) {
                rowReport.message = 'xung dot du lieu: username va email thuoc 2 tai khoan khac nhau'
                failedCount++
                result.push(rowReport)
                continue
            }

            const targetUser = existedByUsername || existedByEmail
            const plainPassword = generateRandomPassword(16)

            try {
                targetUser.password = plainPassword
                targetUser.status = true
                if (!targetUser.role) {
                    targetUser.role = userRole._id
                }
                await targetUser.save()
                const mailInfo = await sendAccountPasswordMail(targetUser.email, targetUser.username, plainPassword)

                rowReport.status = 'success'
                rowReport.username = targetUser.username
                rowReport.email = targetUser.email
                rowReport.mailMessageId = mailInfo && mailInfo.messageId ? mailInfo.messageId : ''
                rowReport.message = 'tai khoan da ton tai, da cap nhat mat khau va gui lai mail'
                successCount++
                result.push(rowReport)
            } catch (error) {
                rowReport.message = error.message
                failedCount++
                result.push(rowReport)
            }
            continue
        }

        const plainPassword = generateRandomPassword(16)

        try {
            const newUser = new userModel({
                username,
                email,
                password: plainPassword,
                role: userRole._id,
                status: true
            })

            await newUser.save()

            try {
                const mailInfo = await sendAccountPasswordMail(email, username, plainPassword)
                rowReport.mailMessageId = mailInfo && mailInfo.messageId ? mailInfo.messageId : ''
            } catch (mailError) {
                await userModel.deleteOne({ _id: newUser._id })
                throw new Error(`gui email that bai: ${mailError.message}`)
            }

            existingUsernameSet.add(username)
            existingEmailSet.add(email)
            seenUsername.add(username)
            seenEmail.add(email)

            rowReport.status = 'success'
            rowReport.message = 'tao tai khoan va gui mail thanh cong'
            successCount++
            result.push(rowReport)
        } catch (error) {
            rowReport.message = error.message
            failedCount++
            result.push(rowReport)
        }
    }

    res.send({
        total: result.length,
        success: successCount,
        failed: failedCount,
        resendIfExists,
        result
    })
})



module.exports = router;