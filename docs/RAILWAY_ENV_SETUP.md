# ⚙️ Railway Environment Variables - Copy & Paste Ready!

## 🎯 Add These to Railway NOW

Go to: **Railway Dashboard** → Your backend service → **Variables** → **Add Variable**

---

## 📋 Hubtel Variables:

### Variable 1:
```
Name:  HUBTEL_API_KEY
Value: YOUR_HUBTEL_API_KEY
```

### Variable 2:
```
Name:  HUBTEL_API_ID
Value: GR69OD8
```

### Variable 3:
```
Name:  HUBTEL_CHECKOUT_URL
Value: https://payproxyapi.hubtel.com/items/initiate
```

---

## ✅ After Adding Variables:

1. Click **"Deploy"** in Railway
2. Wait **60-90 seconds** for deployment
3. **Test the payment flow!**

---

## 🧪 Test

Creates a GHS 1 Hubtel checkout without charging anyone (needs the admin key):

```bash
curl -H "x-admin-key: YOUR_ADMIN_KEY" https://byupay.up.railway.app/api/test-hubtel
```
