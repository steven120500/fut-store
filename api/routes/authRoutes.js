import express from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import User from '../models/User.js';
import sendEmail from '../utils/sendEmail.js';
import { asString, escapeHtml } from '../utils/security.js';
import { signToken, requireSuper } from '../middleware/auth.js';
import { rateLimit } from '../middleware/rateLimit.js';

const router = express.Router();
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 10 });
const emailLimiter = rateLimit({ windowMs: 60 * 60 * 1000, max: 5, message: 'Demasiadas solicitudes. Intenta más tarde.' });

/**
 * 1️⃣ REGISTRO DE USUARIOS
 */
router.post('/register', authLimiter, async (req, res) => {
  try {
    const { firstName, lastName, phone, password, roles } = req.body;
    const email = asString(req.body.email).trim().toLowerCase();

    if (!firstName || !lastName || !email || !phone || !password) {
      return res.status(400).json({ message: 'Todos los campos son obligatorios' });
    }

    if (!/^\d{8}$/.test(phone)) {
      return res.status(400).json({ message: 'El celular debe tener exactamente 8 números' });
    }

    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return res.status(400).json({ message: 'No se pudo crear la cuenta con ese correo. Si ya tienes cuenta, inicia sesión o recupera tu contraseña.' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const newUser = new User({
      username: email, 
      firstName,
      lastName,
      email,
      phone,
      password: hashedPassword,
      // Solo el superadmin puede asignar roles; un registro público siempre queda sin permisos
      roles: req.user?.isSuperUser && Array.isArray(roles) ? roles.filter((r) => typeof r === 'string') : [],
      isSuperUser: false 
    });

    await newUser.save();
    res.status(201).json({ message: 'Usuario registrado correctamente' });

  } catch (error) {
    console.error('Error en registro:', error);
    res.status(500).json({ message: 'Error al registrar usuario' });
  }
});

/**
 * 2️⃣ LOGIN DE USUARIOS
 */
router.post('/login', authLimiter, async (req, res) => {
  try {
    const email = asString(req.body.email).trim().toLowerCase();
    const password = asString(req.body.password);
    if (!email || !password) {
      return res.status(400).json({ message: 'Correo y contraseña son obligatorios' });
    }

    const user = await User.findOne({ email }).select('+password');
    if (!user) {
      return res.status(401).json({ message: 'Credenciales inválidas' });
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(401).json({ message: 'Credenciales inválidas' });
    }

    let token;
    try {
      token = signToken(user);
    } catch (e) {
      console.error('🚨 Login bloqueado:', e.message);
      return res.status(500).json({ message: 'El servidor no está configurado para iniciar sesión. Contacta al administrador.' });
    }

    res.json({
      token, 
      id: user._id,
      firstName: user.firstName,
      lastName: user.lastName,
      email: user.email,
      phone: user.phone,
      roles: user.roles,
      isSuperUser: user.isSuperUser,
    });

  } catch (error) {
    console.error("Error en login:", error);
    res.status(500).json({ message: 'Error al iniciar sesión' });
  }
});

/**
 * 3️⃣ SOLICITAR RECUPERACIÓN
 */
router.post('/forgot-password', emailLimiter, async (req, res) => {
  try {
    const email = asString(req.body.email).trim().toLowerCase();
    if (!email) return res.status(400).json({ message: 'Correo inválido' });
    const user = await User.findOne({ email });

    // Respuesta genérica: no revelar qué correos están registrados
    if (!user) {
      return res.json({ message: 'Si el correo está registrado, te enviamos un enlace.' });
    }

    const resetToken = crypto.randomBytes(20).toString('hex');
    user.resetPasswordToken = crypto.createHash('sha256').update(resetToken).digest('hex');
    user.resetPasswordExpires = Date.now() + 3600000; 

    await user.save();

    const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:5173';
    const resetUrl = `${frontendUrl}/reset-password/${resetToken}`;

    const message = `
      <div style="font-family: sans-serif; max-width: 600px; margin: auto; border: 1px solid #eee; padding: 20px; border-radius: 10px;">
        <h2 style="color: #333; text-align: center;">FutStore - Recuperación</h2>
        <p>Hola, <strong>${escapeHtml(user.firstName || 'Usuario')}</strong>.</p>
        <p>Has solicitado restablecer tu contraseña. Haz clic abajo:</p>
        <div style="text-align: center; margin: 30px 0;">
          <a href="${resetUrl}" style="background-color: #000; color: #fff; padding: 14px 28px; text-decoration: none; border-radius: 8px; font-weight: bold;">RESTABLECER CONTRASEÑA</a>
        </div>
      </div>
    `;

    await sendEmail({
      email: user.email,
      subject: 'Recuperar Contraseña - FutStore',
      message
    });
    
    res.json({ message: 'Correo enviado con éxito' });

  } catch (error) {
    console.error("Error en forgot-password:", error);
    res.status(500).json({ message: 'Error en el servidor' });
  }
});

/**
 * 4️⃣ RESTABLECER CONTRASEÑA
 */
router.post('/reset-password/:token', async (req, res) => {
  try {
    const newPassword = asString(req.body.password);
    if (newPassword.length < 6 || !/[A-Z]/.test(newPassword) || !/\d/.test(newPassword)) {
      return res.status(400).json({ message: 'La contraseña debe tener al menos 6 caracteres, una mayúscula y un número' });
    }

    const resetPasswordToken = crypto.createHash('sha256').update(String(req.params.token)).digest('hex');

    const user = await User.findOne({
      resetPasswordToken,
      resetPasswordExpires: { $gt: Date.now() }
    });

    if (!user) {
      return res.status(400).json({ message: 'El enlace es inválido o ha expirado' });
    }

    user.password = await bcrypt.hash(newPassword, 10);
    user.resetPasswordToken = undefined;
    user.resetPasswordExpires = undefined;

    await user.save();
    res.json({ message: 'Contraseña actualizada correctamente' });

  } catch (error) {
    res.status(500).json({ message: 'Error al actualizar contraseña' });
  }
});

/**
 * 🛠️ RUTAS DE ADMINISTRACIÓN (GET Y DELETE)
 */

// Obtener todos los usuarios
router.get('/users', requireSuper, async (req, res) => {
  try {
    const users = await User.find({}, '-password').sort({ createdAt: -1 }).lean();
    res.json(users);
  } catch (error) {
    res.status(500).json({ message: 'Error al obtener usuarios' });
  }
});

// Eliminar usuario (100% BLINDADO) 🛡️
router.delete('/users/:id', requireSuper, async (req, res) => {
  try {
    const { id } = req.params;
    
    console.log("➡️ Intentando borrar usuario con ID:", id);

    // 1. Validar que el ID no llegue como "undefined" desde el frontend
    if (!id || id === 'undefined' || id === 'null') {
      return res.status(400).json({ message: "ID de usuario inválido proporcionado por el sistema." });
    }

    // 2. Verificar si el usuario a borrar realmente existe
    const userToDelete = await User.findById(id);
    if (!userToDelete) {
      return res.status(404).json({ message: 'Usuario no encontrado en la base de datos' });
    }

    // 3. SEGURIDAD: Impedir borrar al SuperUser
    if (userToDelete.isSuperUser) {
      return res.status(403).json({ message: '⛔ No se puede eliminar al SuperAdmin' });
    }

    // 4. Eliminar permanentemente
    await User.findByIdAndDelete(id);
    console.log("✅ Usuario borrado con éxito:", id);
    res.json({ message: 'Usuario eliminado correctamente' });

  } catch (error) {
    console.error("❌ Error interno al eliminar:", error);
    res.status(500).json({ message: 'Error interno del servidor al eliminar usuario' });
  }
});

export default router;