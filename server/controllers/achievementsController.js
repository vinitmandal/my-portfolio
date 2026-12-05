const pool = require('../config/db');
const path = require('path');
const fs = require('fs');
const { uploadToCloudinary, deleteFromCloudinary } = require('../utils/cloudinaryUpload');

const getSafeUploadPath = (filePath) => {
  if (typeof filePath !== 'string' || !filePath.startsWith('/uploads/')) return null;
  const uploadsRoot = path.resolve(__dirname, '..', 'uploads');
  const absolutePath = path.resolve(uploadsRoot, filePath.slice('/uploads/'.length));
  return absolutePath.startsWith(`${uploadsRoot}${path.sep}`) ? absolutePath : null;
};

const removeLocalUpload = async (filePath) => {
  const absolutePath = getSafeUploadPath(filePath);
  if (absolutePath && fs.existsSync(absolutePath)) {
    await fs.promises.unlink(absolutePath);
  }
};

const getCloudinaryPublicId = (imageUrl) => {
  if (typeof imageUrl !== 'string') return null;
  try {
    const url = new URL(imageUrl);
    if (url.hostname !== 'res.cloudinary.com') return null;
    const parts = url.pathname.split('/upload/');
    if (parts.length !== 2) return null;
    const pathParts = parts[1].split('/');
    if (/^v\d+$/.test(pathParts[0] || '')) pathParts.shift();
    const lastPart = pathParts.pop();
    if (!lastPart) return null;
    pathParts.push(lastPart.replace(/\.[^.]+$/, ''));
    return pathParts.join('/');
  } catch {
    return null;
  }
};

const removeAchievementImage = async (imageUrl) => {
  const publicId = getCloudinaryPublicId(imageUrl);
  if (publicId) {
    await deleteFromCloudinary(publicId, 'image');
  } else {
    await removeLocalUpload(imageUrl);
  }
};

// GET /api/achievements
const getAchievements = async (req, res, next) => {
  try {
    const [achievements] = await pool.execute('SELECT * FROM achievements ORDER BY display_order ASC');
    res.json({ success: true, data: achievements });
  } catch (error) {
    next(error);
  }
};

// POST /api/achievements
const createAchievement = async (req, res, next) => {
  try {
    const { title, organization, description, date, category, image_url, display_order } = req.body;

    const [result] = await pool.execute(
      'INSERT INTO achievements (title, organization, description, date, category, image_url, display_order) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [title, organization || null, description || null, date || null, category || null, image_url || null, Number(display_order) || 0]
    );

    const [achievement] = await pool.execute('SELECT * FROM achievements WHERE id = ?', [result.insertId]);

    res.status(201).json({
      success: true,
      message: 'Achievement created successfully.',
      data: achievement[0],
    });
  } catch (error) {
    next(error);
  }
};

// PUT /api/achievements/:id
const updateAchievement = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { title, organization, description, date, category, image_url, display_order } = req.body;

    const [existing] = await pool.execute('SELECT id, image_url FROM achievements WHERE id = ?', [id]);
    if (existing.length === 0) {
      return res.status(404).json({ success: false, message: 'Achievement not found.' });
    }

    await pool.execute(
      'UPDATE achievements SET title = ?, organization = ?, description = ?, date = ?, category = ?, image_url = ?, display_order = ? WHERE id = ?',
      [
        title,
        organization || null,
        description || null,
        date || null,
        category || null,
        image_url === undefined ? existing[0].image_url : image_url || null,
        Number(display_order) || 0,
        id,
      ]
    );

    const [updated] = await pool.execute('SELECT * FROM achievements WHERE id = ?', [id]);

    res.json({
      success: true,
      message: 'Achievement updated successfully.',
      data: updated[0],
    });
  } catch (error) {
    next(error);
  }
};

// DELETE /api/achievements/:id
const deleteAchievement = async (req, res, next) => {
  try {
    const { id } = req.params;

    const [existing] = await pool.execute('SELECT id, image_url FROM achievements WHERE id = ?', [id]);
    if (existing.length === 0) {
      return res.status(404).json({ success: false, message: 'Achievement not found.' });
    }

    await pool.execute('DELETE FROM achievements WHERE id = ?', [id]);

    let warning = '';
    try {
      await removeAchievementImage(existing[0].image_url);
    } catch (cleanupError) {
      warning = 'Achievement deleted, but its image could not be removed from storage.';
      console.error('Deleted achievement image cleanup failed:', cleanupError.message);
    }

    res.json({
      success: true,
      message: warning || 'Achievement deleted successfully.',
      warning,
    });
  } catch (error) {
    next(error);
  }
};

const removeAchievementImageFromRecord = async (req, res, next) => {
  try {
    const { id } = req.params;
    const [existing] = await pool.execute('SELECT * FROM achievements WHERE id = ?', [id]);
    if (existing.length === 0) {
      return res.status(404).json({ success: false, message: 'Achievement not found.' });
    }

    const existingImageUrl = existing[0].image_url;
    if (!existingImageUrl) {
      return res.json({
        success: true,
        message: 'Achievement already has no image.',
        data: { id: existing[0].id, image_url: null },
      });
    }

    const [result] = await pool.execute(
      'UPDATE achievements SET image_url = NULL WHERE id = ? AND image_url = ?',
      [id, existingImageUrl]
    );
    if (result.affectedRows === 0) {
      const [current] = await pool.execute('SELECT * FROM achievements WHERE id = ?', [id]);
      if (current.length === 0) {
        return res.status(404).json({ success: false, message: 'Achievement not found.' });
      }
      if (current[0].image_url) {
        return res.status(409).json({
          success: false,
          message: 'The achievement image changed before it could be removed. Refresh and try again.',
        });
      }
      return res.json({
        success: true,
        message: 'Achievement image was already removed.',
        data: { id: current[0].id, image_url: null },
      });
    }

    let warning = '';
    try {
      await removeAchievementImage(existingImageUrl);
    } catch (cleanupError) {
      warning = 'The image was removed from the achievement, but could not be deleted from storage.';
      console.error('Achievement image cleanup failed:', cleanupError.message);
    }

    res.json({
      success: true,
      message: warning || 'Achievement image removed successfully.',
      warning,
      data: { id: existing[0].id, image_url: null },
    });
  } catch (error) {
    next(error);
  }
};

const uploadAchievementImage = async (req, res, next) => {
  let newImage = null;
  let saved = false;
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'No image file provided.' });
    }
    const [existing] = await pool.execute('SELECT id, image_url FROM achievements WHERE id = ?', [req.params.id]);
    if (existing.length === 0) {
      return res.status(404).json({ success: false, message: 'Achievement not found.' });
    }
    newImage = await uploadToCloudinary(req.file, {
      folder: 'images',
      prefix: 'achievement',
      resourceType: 'image',
    });
    await pool.execute('UPDATE achievements SET image_url = ? WHERE id = ?', [newImage.url, req.params.id]);
    saved = true;
    let warning = '';
    try {
      await removeAchievementImage(existing[0].image_url);
    } catch (cleanupError) {
      warning = 'Image saved, but the previous image could not be removed from storage.';
      console.error('Replaced achievement image cleanup failed:', cleanupError.message);
    }
    res.json({
      success: true,
      message: warning || 'Achievement image uploaded successfully.',
      data: { image_url: newImage.url },
      warning,
    });
  } catch (error) {
    if (!saved && newImage?.publicId) {
      try {
        await deleteFromCloudinary(newImage.publicId, 'image');
      } catch (cleanupError) {
        console.error('New achievement image cleanup failed:', cleanupError.message);
      }
    }
    next(error);
  }
};

module.exports = {
  getAchievements,
  createAchievement,
  updateAchievement,
  deleteAchievement,
  removeAchievementImageFromRecord,
  uploadAchievementImage,
};
