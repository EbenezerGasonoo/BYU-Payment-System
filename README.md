# 🎓 Pathway - Virtual Card Payment System

Modern, secure payment platform for Pathway students to request and receive virtual cards for school fee payments.

---

## 🌟 Features

✅ **Student Registration** - Register with BYU ID and email  
✅ **Payment Requests** - Request virtual cards in USD with live GHS conversion  
✅ **Hubtel Integration** - Secure mobile money payments (MTN, Vodafone, AirtelTigo)  
✅ **Live Exchange Rates** - Real-time USD to GHS conversion  
✅ **5% Processing Fee** - Transparent fee calculation  
✅ **Admin Dashboard** - Manage requests and assign cards  
✅ **Payment Tracking** - Real-time payment status updates  
✅ **Email Notifications** - Automated admin alerts  
✅ **Live Chat** - Real-time support via Socket.io  
✅ **PWA Support** - Install as mobile app  

---

## 🚀 Live URLs

**Frontend:** https://byupay.vercel.app  
**Backend API:** https://byupay.up.railway.app  
**Admin Dashboard:** https://byupay.vercel.app/admin  

---

## 🛠️ Tech Stack

### Frontend:
- **React** - UI framework
- **Vite** - Build tool  
- **React Router** - Navigation
- **Axios** - API calls
- **Socket.io Client** - Real-time chat
- **Vercel** - Hosting

### Backend:
- **Node.js** - Runtime
- **Express** - Web framework
- **MongoDB** - Database (Atlas)
- **Socket.io** - WebSocket server
- **Hubtel** (Ghana) and **Paystack** (Nigeria) - Payment processing
- **Railway** - Hosting

---

## 💳 Payment Integration

### Hubtel Mobile Money:
- Supports: MTN, Vodafone, AirtelTigo
- Method: Online Checkout (hosted page)
- Auto-verification via callbacks

### Status:
⏳ **Awaiting IP whitelisting** (1-2 business days)  
📧 **Action Required:** See `docs/EMAIL_TO_HUBTEL_READY.md`

---

## ⚙️ Setup & Configuration

### Local Development:

```bash
# Start backend
cd backend
npm install
npm start

# Start frontend (new terminal)
cd frontend
npm install
npm run dev
```

### Environment Variables:

See `docs/RAILWAY_ENV_SETUP.md` for complete Railway configuration.

**Required:**
- MongoDB URI
- Hubtel API credentials
- Admin key

---

## 📚 Documentation

All guides are in the `docs/` folder:

- **EMAIL_TO_HUBTEL_READY.md** ⚡ Send this email NOW!
- **HUBTEL_IP_WHITELISTING_GUIDE.md** - IP whitelisting steps
- **RAILWAY_ENV_SETUP.md** - Environment variables
- **ROUTES_REFERENCE.md** - API endpoints

---

## 🔑 Admin Access

**URL:** https://byupay.vercel.app/admin  
**Admin Key:** set via the `ADMIN_KEY` environment variable on Railway (never commit it)  
*Change this in production!*  
**Email code sign-in:** list admin emails in `ADMIN_EMAILS` on Railway (comma-separated). Those people can ask for a 6-digit code by email instead of typing the key; a session lasts 12 hours. Taking an email off the list signs that person out.  
**Admin phone app:** open the admin on your phone and use **Phone alerts** in the sidebar to install it as "KP Admin" and turn on notifications for new chat messages and payments. The server needs `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` on Railway; create them with `npx web-push generate-vapid-keys`. On iPhone (iOS 16.4 or later), notifications only work in the installed app.

---

## 🧪 Testing

**Health Check:**
```bash
curl https://byupay.up.railway.app/api/health
```

**Get Server IP:**
```bash
curl https://byupay.up.railway.app/api/my-ip
```

**Test Hubtel Integration** (creates a GHS 1 checkout; needs the admin key):
```bash
curl -H "x-admin-key: YOUR_ADMIN_KEY" https://byupay.up.railway.app/api/test-hubtel
```

---

## 📊 Project Structure

```
BYU Payment System/
├── backend/              # Node.js Express API
│   ├── config/          # Database configuration
│   ├── models/          # MongoDB models
│   ├── routes/          # API routes
│   ├── utils/           # Helper services (payments, cards, email)
│   └── server.js        # Main server file
├── frontend/            # React application
│   ├── src/
│   │   ├── api/        # API client
│   │   ├── components/ # React components
│   │   └── pages/      # Page components
│   └── public/         # Static assets
├── docs/                # Documentation
└── scripts/             # Utility scripts
```

---

## 🔒 Security

- ✅ Environment variables for sensitive data
- ✅ Admin key authentication
- ✅ MongoDB Atlas with IP whitelist
- ✅ CORS configured
- ✅ HTTPS only in production
- ✅ Input validation

---

## 📞 Support

**Hubtel:** support@hubtel.com  
**Railway:** team@railway.app  
**MongoDB:** support.mongodb.com  

---

## 📝 License

Private - BYU Pathway Ghana

---

## 🎯 Current Status

✅ **Deployed to production**  
✅ **Payment system integrated**  
⏳ **Hubtel IP whitelisting pending**  

**Next Action:** Send email to Hubtel (see `docs/EMAIL_TO_HUBTEL_READY.md`)

---

**Built for BYU Pathway Ghana** 🎓
