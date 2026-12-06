// يعمل في خلفية الهاتف ليُظهر الإشعارات حتى لو كان الموقع مغلقاً
importScripts("https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging-compat.js");

firebase.initializeApp({
  apiKey: "AIzaSyCTrqRb-yvxlKEbJHjffo6IXPLf__jE088",
  authDomain: "mawasim-ly.firebaseapp.com",
  projectId: "mawasim-ly",
  storageBucket: "mawasim-ly.firebasestorage.app",
  messagingSenderId: "264789667841",
  appId: "1:264789667841:web:4eb705ae913e02c40d9000"
});
firebase.messaging();
