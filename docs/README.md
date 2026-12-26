# 📚 BYU Payment System - Documentation

## 🎯 Quick Links

### ⚡ **ACTION REQUIRED:**
**📧 [EMAIL_TO_HUBTEL_READY.md](./EMAIL_TO_HUBTEL_READY.md)** - Send this to Hubtel NOW!  
Your Railway IP: **208.77.244.86** needs whitelisting

---

## 📖 Essential Guides

### Payment Integration:
- **[HUBTEL_SETUP_GUIDE.md](./HUBTEL_SETUP_GUIDE.md)** - Hubtel Online Checkout setup
- **[HUBTEL_IP_WHITELISTING_GUIDE.md](./HUBTEL_IP_WHITELISTING_GUIDE.md)** - How to whitelist your IP with Hubtel

### Configuration:
- **[RAILWAY_ENV_SETUP.md](./RAILWAY_ENV_SETUP.md)** - Railway environment variables (copy & paste ready)
- **[ROUTES_REFERENCE.md](./ROUTES_REFERENCE.md)** - All API endpoints reference

---

## 🚀 Quick Start

### 1. Production URLs:
- **Frontend:** https://byupay.vercel.app
- **Backend:** https://byupay.up.railway.app
- **Health Check:** https://byupay.up.railway.app/api/health
- **IP Detection:** https://byupay.up.railway.app/api/my-ip

### 2. Current Status:
✅ App is deployed and running  
✅ Payment system integrated  
⏳ Waiting for Hubtel IP whitelisting (1-2 days)  

### 3. Next Steps:
1. Send email from `EMAIL_TO_HUBTEL_READY.md` to support@hubtel.com
2. Add environment variables to Railway (see `RAILWAY_ENV_SETUP.md`)
3. Wait for Hubtel confirmation
4. Test payment flow

---

## 🎯 Admin Access

**Admin Dashboard:** https://byupay.vercel.app/admin  
**Admin Key:** the `ADMIN_KEY` environment variable (not stored in the repo)

---

## 📞 Support Contacts

**Hubtel Support:**
- Email: support@hubtel.com
- Phone: +233 30 281 0808

**Railway Support:**
- Email: team@railway.app
- Dashboard: https://railway.app

---

## 🔧 Troubleshooting

**Issue:** Payment fails with "Failed to initiate payment"  
**Cause:** Hubtel IP not whitelisted (403 Forbidden)  
**Solution:** Send email to Hubtel (see EMAIL_TO_HUBTEL_READY.md)

**Issue:** Need to check server IP  
**Solution:** Visit https://byupay.up.railway.app/api/my-ip

---

**All documentation is organized and up-to-date!** ✅

