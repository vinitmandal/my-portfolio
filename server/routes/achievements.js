const express = require('express');
const router = express.Router();
const {
  getAchievements,
  createAchievement,
  updateAchievement,
  deleteAchievement,
  removeAchievementImageFromRecord,
  uploadAchievementImage,
} = require('../controllers/achievementsController');
const { verifyToken } = require('../middleware/auth');
const { achievementRules, idParamRule, handleValidation } = require('../middleware/validate');
const { createFileUpload, imageFormats } = require('../middleware/fileUpload');
const achievementImageUpload = createFileUpload({
  folder: 'images',
  prefix: 'achievement',
  formats: imageFormats,
});

// Public
router.get('/', getAchievements);

// Admin only
router.post('/', verifyToken, achievementRules, handleValidation, createAchievement);
router.put('/:id', verifyToken, idParamRule, achievementRules, handleValidation, updateAchievement);
router.delete('/:id/image', verifyToken, idParamRule, handleValidation, removeAchievementImageFromRecord);
router.delete('/:id', verifyToken, idParamRule, handleValidation, deleteAchievement);
router.post(
  '/:id/image',
  verifyToken,
  idParamRule,
  handleValidation,
  achievementImageUpload.upload.single('image'),
  achievementImageUpload.validateSignature,
  uploadAchievementImage
);

module.exports = router;
