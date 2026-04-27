const express = require('express');
const path = require('path');
const cors = require('cors');
const bodyParser = require('body-parser');

// для авторизации и сессий
const session = require('express-session');
const bcrypt = require('bcrypt');

const Database = require('./database');


const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors({
    origin: true,
    credentials: true
}));
app.use(bodyParser.json());
app.use(bodyParser.urlencoded({ extended: true }));
app.use(express.static('public'));

app.use(session({
    store: new session.MemoryStore(),
    name: 'sid',
    secret: process.env.SESSION_SECRET || '0123456789',
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      // secure: true, // включите при HTTPS
      maxAge: 1000 * 60 * 60 * 2 // 2 часа
    }
  }));

let db = null;
let isDbReady = false;
let pendingRequests = [];

// Для обработки запросов
const handleRequest = (req, res, handler) => {
    if (isDbReady) {
        handler(req, res);
    } else {
        pendingRequests.push({ req, res, handler });
    }
};

// Для обработки отложенных запросов
const processPendingRequests = () => {
    pendingRequests.forEach(({ req, res, handler }) => {
        handler(req, res);
    });
    pendingRequests = [];
};

// Middleware для защиты маршрутов от неавторизованных пользователей
function requireAuth(req, res, next) {
    try {
        // простая и безопасная проверка
        if (req && req.session && Number.isInteger(req.session.userId) && req.session.userId > 0) {
            return next();
        }
        if (req && req.session && typeof req.session.userId === 'string' && req.session.userId.trim() !== '') {
            return next();
        }
        return res.status(401).json({ success: false, error: 'Требуется авторизация' });
    } catch (err) {
        console.error('requireAuth error:', err);
        return res.status(401).json({ success: false, error: 'Требуется авторизация' });
    }
}

// Middleware для защиты маршрутов по администрированию
function requireAdmin(req, res, next) {
    try{
        if (req && req.session && req.session.userId && req.session.role === 'admin') {
            return next();
        }
        return res.status(403).json({ success: false, error: 'Требуются права администратора' });
    } catch (err) {
        console.error('requireAdmin error:', err);
        return res.status(403).json({ success: false, error: 'Требуются права администратора' });
    }
}


// Запуск сервера
async function startServer() {
    try {
        db = new Database();
        db.onReady = () => {
            console.log('База данных готова к работе');
            isDbReady = true;
            processPendingRequests();
        };
        
        db.onError = (error) => {
            console.error('Ошибка базы данных:', error);
            process.exit(1);
        };
        
        // API-маршруты
        
        // Пользователи

        app.post('/api/users', (req, res) => {
            handleRequest(req, res, async (req, res) => {
                try {
                    const { name } = req.body;
                    let user = await db.getUserByName(name);
                    if (!user) {
                        const userId = await db.createUser(name);
                        user = await db.getUserByName(name);
                    }
                    res.json({ success: true, data: user });
                } catch (error) {
                    console.error('API Error:', error);
                    res.status(500).json({ success: false, error: error.message });
                }
            });
        });

        // Тесты
        app.get('/api/tests', (req, res) => {
            handleRequest(req, res, async (req, res) => {
                try {
                    const tests = await db.getAllTests();
                    res.json({ success: true, data: tests });
                } catch (error) {
                    console.error('API Error:', error);
                    res.status(500).json({ success: false, error: error.message });
                }
            });
        });

        app.get('/api/tests/:id', (req, res) => {
            handleRequest(req, res, async (req, res) => {
                try {
                    const test = await db.getTestById(req.params.id);
                    if (test) {
                        res.json({ success: true, data: test });
                    } else {
                        res.status(404).json({ success: false, error: 'Тест не найден' });
                    }
                } catch (error) {
                    console.error('API Error:', error);
                    res.status(500).json({ success: false, error: error.message });
                }
            });
        });

        // Результаты
        app.post('/api/results', (req, res) => {
            handleRequest(req, res, async (req, res) => {
                try {
                    const { test_id, total_score } = req.body;
                    
                    // Сохраняем результаты
                    await db.saveFullTestResult(req.session.userId, test_id, total_score);
                    
                    res.json({ success: true, data: { user_id: req.session.userId } });
                } catch (error) {
                    console.error('API Error:', error);
                    res.status(500).json({ success: false, error: error.message });
                }
            });
        });

        app.get('/api/results/user/:userId', (req, res) => {
            handleRequest(req, res, async (req, res) => {
                try {
                    const results = await db.getUserResults(req.params.userId);
                    res.json({ success: true, data: results });
                } catch (error) {
                    console.error('API Error:', error);
                    res.status(500).json({ success: false, error: error.message });
                }
            });
        });

        app.post('/register', (req, res) => {
            handleRequest(req, res, async (req, res) => {
                try {
                    const { username, password, role = 'user' } = req.body;
                    if (!username || !password) return res.status(400).json({ success: false, error: 'Заполните все поля' });
            
                    const existing = await db.getUserByName(username);
                    if (existing) return res.status(409).json({ success: false, error: 'Пользователь уже существует' });
            
                    const hash = await bcrypt.hash(password, 10);
                    const userId = await db.createUser(username, role, hash);
                    const user = await db.getUserByName(username);
            
                    // Устанавливаем сессию
                    req.session.userId = user.id;
                    req.session.username = user.name;
                    req.session.role = user.role;
            
                    res.json({ success: true, data: { id: user.id, name: user.name } });
                } catch (err) {
                    console.error('Register error:', err);
                    res.status(500).json({ success: false, error: 'Серверная ошибка' });
                }
            });
        });
        
        app.post('/login', (req, res) => {
            handleRequest(req, res, async (req, res) => {
                try {
                    const { username, password } = req.body;
                    if (!username || !password) return res.status(400).json({ success: false, error: 'Заполните все поля' });
            
                    const user = await db.getUserByName(username);
                    if (!user || !user.password) return res.status(401).json({ success: false, error: 'Неверные учетные данные' });
            
                    const match = await bcrypt.compare(password, user.password);
                    if (!match) return res.status(401).json({ success: false, error: 'Неверные учетные данные' });
            
                    req.session.userId = user.id;
                    req.session.username = user.name;
                    req.session.role = user.role;
            
                    res.json({ success: true });
                } catch (err) {
                    console.error('Login error:', err);
                    res.status(500).json({ success: false, error: 'Серверная ошибка' });
                }
            });
        });
        
        app.post('/logout', (req, res) => {
            handleRequest(req, res, (req, res) => {
                req.session.destroy(err => {
                    if (err) {
                    console.error('Logout error:', err);
                    return res.status(500).json({ success: false, error: 'Ошибка при выходе' });
                    }
                    res.clearCookie('sid');
                    res.json({ success: true });
                });
            });
        });
        
        // Маршрут для проверки текущего пользователя
        app.get('/me', (req, res) => {
            handleRequest(req, res, async (req, res) => {
                try {
                    const sid = req && req.session && req.session.userId;
                    if (!sid) 
                        return res.json({ authenticated: false });
                    const user = await db.getUserByName(req.session.username);
                    if (user) {
                    return res.json({
                        authenticated: true,
                        user: { id: user.id, 
                            name: user.name, 
                            role: user.role || req.session.role || 'user' , 
                            count_test: user.count_test,
                            total_score: user.total_score
                        }
                    });
                    } else {
                    // Если пользователь не найден в БД — уничтожим сессию и вернём unauth
                    req.session.destroy?.(() => {});
                    return res.json({ authenticated: false });
                    }
                } catch (err) {
                    console.error('/me error:', err);
                    return res.json({ authenticated: false });
                }
            });
        });

        // Отдача админской панели (только авторизованным)
        app.get('/admin', requireAdmin, (req, res) => {
            handleRequest(req, res, async (req, res) => {
                try {
                    res.sendFile(path.join(__dirname, 'public', 'admin.html'));
                } catch (err) {
                    console.error(err);
                    res.status(500).json({ success: false, error: err.message });
                }
            });
        });

        app.get('/admin/tests', requireAuth, (req, res) => {
            handleRequest(req, res, async (req, res) => {
                try {
                    const tests = await db.getAllTests();
                    res.json({ success: true, data: tests });
                } catch (err) {
                    console.error(err);
                    res.status(500).json({ success: false, error: err.message });
                }
            });
        });
        
        // Создать тест
        app.post('/admin/tests', requireAuth, (req, res) => {
            handleRequest(req, res, async (req, res) => {
                try {
                    const { name, creator, description, max_score, time_limit, is_active } = req.body;
                    if (!name) return res.status(400).json({ success: false, error: 'name required' });
                    const id = await db.createTest({ name, creator, description, max_score: max_score || 0, time_limit: time_limit || null, is_active: is_active ? 1 : 0 });
                    const test = await db.getTestById(id);
                    res.json({ success: true, data: test });
                } catch (err) {
                    console.error(err);
                    res.status(500).json({ success: false, error: err.message });
                }
            });
        });

        app.get('/admin/tests/:id', requireAuth, (req, res) => {
            handleRequest(req, res, async (req, res) => {
                try {
                    const test = await db.getTestById(req.params.id);
                    if (!test) return res.status(404).json({ success: false, error: 'Тест не найден' });
                    res.json({ success: true, data: test });
                } catch (err) {
                    console.error('/admin/tests/:id error:', err);
                    res.status(500).json({ success: false, error: err.message });
                }
            });
        });
        
        // Обновить тест
        app.put('/admin/tests/:id', requireAuth, (req, res) => {
            handleRequest(req, res, async (req, res) => {
                try {
                    const id = req.params.id;
                    const fields = req.body;
                    await db.updateTest(id, fields);
                    const test = await db.getTestById(id);
                    res.json({ success: true, data: test });
                } catch (err) {
                    console.error(err);
                    res.status(500).json({ success: false, error: err.message });
                }
            });
        });
        
        // Удалить тест
        app.delete('/admin/tests/:id', requireAuth, (req, res) => {
            handleRequest(req, res, async (req, res) => {
                try {
                    await db.deleteTest(req.params.id);
                    res.json({ success: true });
                } catch (err) {
                    console.error(err);
                    res.status(500).json({ success: false, error: err.message });
                }
            });
        });
        
        // Вопросы теста
        app.get('/admin/tests/:id/questions', requireAuth, (req, res) => {
            handleRequest(req, res, async (req, res) => {
                try {
                    const questions = await db.getAllQuestionsByTest(req.params.id);
                    res.json({ success: true, data: questions });
                } catch (err) {
                    console.error(err);
                    res.status(500).json({ success: false, error: err.message });
                }
            });
        });
        
        // Создать вопрос
        app.post('/admin/questions', requireAuth, (req, res) => {
            handleRequest(req, res, async (req, res) => {
                try {
                    const { id_test, type, text, points, options, correct, sort_order } = req.body;
                    if (!id_test || !type || !text || (points <= 0))
                        return res.status(400).json({ success: false, error: 'id_test, type, text не заполнены или количество баллов <= 0' });
                    const qid = await db.createQuestion({ id_test, type, text, points: points || 0, options: options || [], correct: correct || [], sort_order: sort_order || 0 });
                    const q = await db.getQuestionById(qid);
                    res.json({ success: true, data: q });
                } catch (err) {
                    console.error(err);
                    res.status(500).json({ success: false, error: err.message });
                }
            });
        });
        
        // Обновить вопрос
        app.put('/admin/questions/:id', requireAuth, (req, res) => {
            handleRequest(req, res, async (req, res) => {
                try {
                    const id = req.params.id;
                    const fields = req.body;
                    await db.updateQuestion(id, fields);
                    const q = await db.getQuestionById(id);
                    res.json({ success: true, data: q });
                } catch (err) {
                    console.error(err);
                    res.status(500).json({ success: false, error: err.message });
                }
            });
        });
        
        // Удалить вопрос
        app.delete('/admin/questions/:id', requireAuth, (req, res) => {
            handleRequest(req, res, async (req, res) => {
                try {
                    await db.deleteQuestion(req.params.id);
                    res.json({ success: true });
                } catch (err) {
                    console.error(err);
                    res.status(500).json({ success: false, error: err.message });
                }
            });
        });

        // Корневой маршрут
        app.get('/', (req, res) => {
            res.sendFile(path.join(__dirname, 'public', 'index.html'));
        });

        // Запуск сервера
        const server = app.listen(PORT, () => {
            console.log(`\nСервер запущен на порту ${PORT}`);
            console.log(`Откройте в браузере: http://localhost:${PORT}`);
            console.log(`API тестирование: http://localhost:${PORT}/api/(коллекция в БД)`);
        });
        
        // Обработка ошибок сервера
        server.on('error', (error) => {
            if (error.code === 'EADDRINUSE') {
                console.error(`Порт ${PORT} уже используется.`);
                process.exit(1);
            } else {
                console.error('Ошибка сервера:', error);
                process.exit(1);
            }
        });
        
    } catch (error) {
        console.error('Ошибка при запуске сервера:', error);
        process.exit(1);
    }
}

// Закрытие сервера
process.on('SIGINT', () => {
    if (db) {
        db.close();
    }
    console.log('Сервер остановлен');
    process.exit(0);
});

process.on('SIGTERM', () => {
    if (db) {
        db.close();
    }
    console.log('Сервер остановлен');
    process.exit(0);
});

// Запуск сервера
startServer();