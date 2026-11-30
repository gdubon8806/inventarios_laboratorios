import { initializeApp } from "firebase/app";
import { getFirestore } from 'firebase/firestore'
import { getStorage } from "firebase/storage";
import { getAuth } from "firebase/auth";
import { initializeAppCheck, ReCaptchaV3Provider } from "firebase/app-check";
// import firebaseui from 'firebaseui';

// Your web app's Firebase configuration
// For Firebase JS SDK v7.20.0 and later, measurementId is optional
const firebaseConfig = {
    apiKey: process.env.NEXT_PUBLIC_apiKey,
    authDomain: process.env.NEXT_PUBLIC_authDomain,
    projectId: process.env.NEXT_PUBLIC_projectId,
    storageBucket: process.env.NEXT_PUBLIC_storageBucket,
    messagingSenderId: process.env.NEXT_PUBLIC_messagingSenderId,
    appId: process.env.NEXT_PUBLIC_appId,
    measurementId: process.env.NEXT_PUBLIC_measurementId
};

const app = initializeApp(firebaseConfig);

// App Check (PLAN_OPTIMIZACION_FIREBASE.md §5.3): solo se activa si existe la clave del sitio de reCAPTCHA v3 en
// NEXT_PUBLIC_RECAPTCHA_SITE_KEY (Vercel). Sin la clave la app funciona igual que antes. Primero dejar App Check en
// modo «monitorear» en la consola de Firebase y aplicarlo solo cuando las métricas muestren tráfico verificado.
const recaptchaKey = process.env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY;
if (typeof window !== 'undefined' && recaptchaKey) {
    try {
        initializeAppCheck(app, { provider: new ReCaptchaV3Provider(recaptchaKey), isTokenAutoRefreshEnabled: true });
    } catch (error) {
        console.error('No se pudo iniciar App Check:', error);
    }
}

const auth = getAuth(app);
const firestore = getFirestore(app); 
const storage = getStorage(app);


export { storage, firestore, app, auth };
