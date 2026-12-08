// Configuración WEB de Firebase (no es secreta: identifica el proyecto, la seguridad la dan las reglas de la base de datos).
// Este archivo lo SOBRESCRIBE el workflow de despliegue con las salidas de Terraform (`terraform output -json firebase_web_config`).
export const firebaseConfig = {
  apiKey: '__API_KEY__',
  authDomain: '__AUTH_DOMAIN__',
  databaseURL: '__DATABASE_URL__',
  projectId: '__PROJECT_ID__',
  appId: '__APP_ID__'
};
