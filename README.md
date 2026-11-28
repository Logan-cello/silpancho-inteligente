## 📁 Estructura del Proyecto

```text
silpancho-intelligence/
│
├── frontend/                   # Aplicación web (Interfaz de usuario)
│   ├── src/
│   │   ├── components/         # Componentes reutilizables de UI
│   │   ├── pages/              # Vistas principales de la aplicación
│   │   ├── layouts/            # Plantillas de estructura (navbars, sidebars)
│   │   ├── hooks/              # Custom hooks
│   │   ├── services/           # Conexión y peticiones a la API
│   │   ├── stores/             # Manejo de estado global
│   │   ├── types/              # Definiciones de tipos e interfaces 
│   │   ├── locales/            # Archivos de traducción e internacionalización
│   │   └── utils/              # Funciones auxiliares y helpers
│   └── package.json            # Dependencias y scripts del frontend
│
├── backend/                    # API y lógica de negocio (Python)
│   ├── app/
│   │   ├── main.py             # Punto de entrada de la aplicación
│   │   ├── core/               # Configuración general y seguridad
│   │   ├── database/           # Conexión y sesiones de base de datos
│   │   ├── models/             # Modelos ORM / tablas
│   │   ├── schemas/            # Esquemas de validación (Pydantic)
│   │   ├── routers/            # Endpoints y rutas de la API
│   │   ├── services/           # Lógica de negocio
│   │   └── ai/                 # Modelos, prompts e integración de IA
│   ├── tests/                  # Pruebas unitarias y de integración
│   ├── migrations/             # Migraciones de base de datos
│   └── requirements.txt        # Dependencias del backend
│
├── data/                       # Datos iniciales y datasets de prueba
│   ├── menu.json
│   ├── recetas.json
│   ├── proveedores.json
│   ├── precios_historicos.json
│   ├── inventario.json
│   ├── pedidos.json
│   └── mermas.json
│
├── docs/                       # Documentación técnica y funcional
│   ├── arquitectura.md
│   ├── declaracion_ia.md
│   ├── pruebas.md
│   └── demo.md
│
├── scripts/                    # Scripts de automatización y carga de datos
├── .github/workflows/          # Pipelines de CI/CD con GitHub Actions
├── .env.example                # Plantilla de variables de entorno
├── .gitignore                  # Archivos ignorados por Git
├── README.md                   # Documentación principal del repositorio
└── CHANGELOG.md                # Registro de cambios y versiones
```
