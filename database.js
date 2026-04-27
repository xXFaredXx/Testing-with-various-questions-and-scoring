const sqlite3 = require('sqlite3').verbose();
const path = require('path');

class Database {
    constructor() {
        console.log('Инициализация базы данных...');
        this.db = new sqlite3.Database(path.join(__dirname, 'testing.db'), (err) => {
            if (err) {
                console.error('Ошибка подключения к базе данных:', err);
                process.exit(1);
            } else {
                console.log('Подключено к SQLite базе данных');
                this.initTables();
            }
        });
    }

    async initTables() {
        try {
            // Создание таблицы users
            await this.runQuery(`
                CREATE TABLE IF NOT EXISTS users (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    name TEXT NOT NULL UNIQUE,
                    password TEXT NOT NULL,
                    role TEXT NOT NULL,
                    count_test INTEGER DEFAULT 0,
                    total_score INTEGER DEFAULT 0,
                    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
                )
            `);

            // Создание таблицы tests
            await this.runQuery(`
                CREATE TABLE IF NOT EXISTS tests (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    name TEXT NOT NULL,
                    creator TEXT,
                    description TEXT,
                    max_score INTEGER NOT NULL,
                    time_limit INTEGER,
                    is_active INTEGER DEFAULT 1,
                    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
                )
            `);

            // Создание таблицы questions (связана с tests)
            await this.runQuery(`
                CREATE TABLE IF NOT EXISTS questions (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    id_test INTEGER NOT NULL,
                    type TEXT NOT NULL,
                    text TEXT NOT NULL,
                    points INTEGER NOT NULL,
                    options TEXT,
                    correct TEXT,
                    sort_order INTEGER DEFAULT 0,
                    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                    FOREIGN KEY (id_test) REFERENCES tests(id) ON DELETE CASCADE
                )
            `);

            // Создание таблицы results (связана с users и questions)
            await this.runQuery(`
                CREATE TABLE IF NOT EXISTS results (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    id_user INTEGER NOT NULL,
                    id_test INTEGER NOT NULL,
                    score INTEGER NOT NULL,
                    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                    FOREIGN KEY (id_user) REFERENCES users(id) ON DELETE CASCADE,
                    FOREIGN KEY (id_test) REFERENCES tests(id) ON DELETE CASCADE
                )
            `);

            // Создание индексов для ускорения запросов
            await this.runQuery(`CREATE INDEX IF NOT EXISTS idx_results_user ON results(id_user)`);
            await this.runQuery(`CREATE INDEX IF NOT EXISTS idx_results_test ON results(id_test)`);
            await this.runQuery(`CREATE INDEX IF NOT EXISTS idx_questions_test ON questions(id_test)`);

            console.log('Таблицы успешно созданы');

            // Проверка наличия тестов
            const testCount = await this.getQuery('SELECT COUNT(*) as count FROM tests');
            
            if (testCount.count === 0) {
                console.log('Добавление тестовых данных...');
                await this.insertSampleData();
                console.log('Тестовые данные добавлены');
            } else {
                console.log(`Найдено ${testCount.count} тестов в базе данных`);
                
                // Получаем количество вопросов
                const questionCount = await this.getQuery('SELECT COUNT(*) as count FROM questions');
                console.log(`Найдено ${questionCount.count} вопросов в базе данных`);
                
                // Получаем количество пользователей
                const userCount = await this.getQuery('SELECT COUNT(*) as count FROM users');
                console.log(`Зарегистрировано ${userCount.count} пользователей`);
            }
            
            // Сигнализируем о завершении инициализации
            if (this.onReady) {
                this.onReady();
            }
        } catch (error) {
            console.error('Ошибка инициализации БД:', error);
            if (this.onError) {
                this.onError(error);
            }
        }
    }

    // Вспомогательный метод для выполнения запросов с Promise
    runQuery(sql, params = []) {
        return new Promise((resolve, reject) => {
            this.db.run(sql, params, function(err) {
                if (err) {
                    reject(err);
                } else {
                    resolve(this);
                }
            });
        });
    }

    // Вспомогательный метод для получения одной строки
    getQuery(sql, params = []) {
        return new Promise((resolve, reject) => {
            this.db.get(sql, params, (err, row) => {
                if (err) {
                    reject(err);
                } else {
                    resolve(row);
                }
            });
        });
    }

    // Вспомогательный метод для получения всех строк
    allQuery(sql, params = []) {
        return new Promise((resolve, reject) => {
            this.db.all(sql, params, (err, rows) => {
                if (err) {
                    reject(err);
                } else {
                    resolve(rows);
                }
            });
        });
    }

    async insertSampleData() {
        try {
            // 1. Добавляем тест
            await this.runQuery(
                `INSERT INTO tests (name, creator, description, max_score, time_limit) VALUES (?, ?, ?, ?, ?)`,
                ['Основы веб-разработки', 'Администратор', 'Тест по HTML, CSS и JavaScript', 26, 15]
            );
            
            await this.runQuery(
                `INSERT INTO tests (name, creator, description, max_score, time_limit) VALUES (?, ?, ?, ?, ?)`,
                ['Просто второй тест', 'Администратор', 'Тест на внимательность', 24, 15]
            );

            // 2. Добавляем вопросы для теста
            const questions = [
                {
                    id_test: 1,
                    type: 'single',
                    text: 'Что такое JavaScript?',
                    points: 5,
                    options: JSON.stringify([
                        'Язык программирования для веб-разработки',
                        'Стиль CSS',
                        'База данных',
                        'Фреймворк для PHP'
                    ]),
                    correct: JSON.stringify([0]),
                    sort_order: 1
                },
                {
                    id_test: 1,
                    type: 'multiple',
                    text: 'Какие из перечисленных являются типами данных в JavaScript? (Выберите все верные)',
                    points: 6,
                    options: JSON.stringify(['String', 'Boolean', 'Float128', 'Symbol', 'Integer', 'Object']),
                    correct: JSON.stringify([0, 1, 3, 5]),
                    sort_order: 2
                },
                {
                    id_test: 1,
                    type: 'text',
                    text: 'Какой метод в JavaScript добавляет элемент в конец массива? (Напишите название метода)',
                    points: 4,
                    options: JSON.stringify([]),
                    correct: JSON.stringify(['push', 'push()']),
                    sort_order: 3
                },
                {
                    id_test: 1,
                    type: 'number',
                    text: 'Сколько будет 15 * 4 - 10? (Введите число)',
                    points: 3,
                    options: JSON.stringify([]),
                    correct: JSON.stringify([50]),
                    sort_order: 4
                },
                {
                    id_test: 1,
                    type: 'match',
                    text: 'Сопоставьте технологию с её основным назначением:',
                    points: 8,
                    options: JSON.stringify([
                        { left: 'HTML', matches: ['Структура страницы', 'Стилизация', 'Логика'], correct: 'Структура страницы' },
                        { left: 'CSS', matches: ['Стилизация и оформление', 'Базы данных', 'Серверная логика'], correct: 'Стилизация и оформление' },
                        { left: 'JavaScript', matches: ['Интерактивность и логика', 'Разметка', 'Хранение данных'], correct: 'Интерактивность и логика' },
                        { left: 'Node.js', matches: ['Серверный JavaScript', 'Клиентский скриптинг', 'SQL запросы'], correct: 'Серверный JavaScript' }
                    ]),
                    correct: JSON.stringify({
                        pairs: [
                            { left: 'HTML', correct: 'Структура страницы' },
                            { left: 'CSS', correct: 'Стилизация и оформление' },
                            { left: 'JavaScript', correct: 'Интерактивность и логика' },
                            { left: 'Node.js', correct: 'Серверный JavaScript' }
                        ]
                    }),
                    sort_order: 5
                },
                {
                    id_test: 2,
                    type: 'single',
                    text: 'Что означает аббревиатура HTML?',
                    points: 4,
                    options: JSON.stringify([
                        'Hyper Text Markup Language',
                        'High Tech Modern Link',
                        'Home Tool Markup Language',
                        'Hyper Transfer Markup Language'
                    ]),
                    correct: JSON.stringify([0]),
                    sort_order: 1
                },
                {
                    id_test: 2,
                    type: 'multiple',
                    text: 'Какие фреймворки/библиотеки JavaScript вы знаете?',
                    points: 7,
                    options: JSON.stringify(['React', 'Vue.js', 'Angular', 'Django', 'Laravel', 'jQuery']),
                    correct: JSON.stringify([0, 1, 2, 5]),
                    sort_order: 2
                },
                {
                    id_test: 2,
                    type: 'text',
                    text: 'Как объявить переменную в JavaScript, которая не может быть изменена?',
                    points: 5,
                    options: JSON.stringify([]),
                    correct: JSON.stringify(['const', 'const variable']),
                    sort_order: 3
                },
                {
                    id_test: 2,
                    type: 'number',
                    text: 'Сколько будет 2 + 2 * 2? (Введите число)',
                    points: 3,
                    options: JSON.stringify([]),
                    correct: JSON.stringify([6]),
                    sort_order: 4
                },
                {
                    id_test: 2,
                    type: 'single',
                    text: 'Будет ли JS востребован в будущем?',
                    points: 5,
                    options: JSON.stringify([
                        'Да',
                        'Нет',
                    ]),
                    correct: JSON.stringify([0]),
                    sort_order: 5
                },
            ];
            
            for (const q of questions) {
                await this.runQuery(`
                    INSERT INTO questions (id_test, type, text, points, options, correct, sort_order) 
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                `, [q.id_test, q.type, q.text, q.points, q.options, q.correct, q.sort_order]);
            }

            console.log(`Добавлено 2 теста с ${questions.length} вопросами`);

        } catch (error) {
            console.error('Ошибка при добавлении тестовых данных:', error);
            throw error;
        }
    }

    // Методы для работы с пользователями
    async getUserByName(name) {
        try {
            const user = await this.getQuery('SELECT * FROM users WHERE name = ?', [name]);
            return user;
        } catch (error) {
            console.error('Ошибка получения пользователя:', error);
            throw error;
        }
    }

    async createUser(name, role, passwd_hash) {
        try {
            const result = await this.runQuery(
                'INSERT INTO users (name, password, role, count_test, total_score) VALUES (?, ?, ?, ?, ?)',
                [name, passwd_hash, role, 0, 0]
            );
            return result.lastID;
        } catch (error) {
            console.error('Ошибка создания пользователя:', error);
            throw error;
        }
    }

    async updateUserStats(userId) {
       try {
        // Получаем актуальную статистику из таблицы results
        const stats = await this.allQuery(`
            SELECT 
                COUNT(*) as count_test,
                SUM(score) as total_score
            FROM results 
            WHERE id_user = ?
        `, [userId]);
        
        const countTest = stats.length > 0 ? (stats[0].count_test || 0) : 0;
        const totalScore = stats.length > 0 ? (stats[0].total_score || 0) : 0;

        // Обновляем статистику пользователя        
        await this.runQuery(`
            UPDATE users 
            SET count_test = ?,
                total_score = ?
            WHERE id = ?
        `, [countTest, totalScore, userId]
        );
        
        return {
            count_test: countTest,
            total_score: totalScore
        };
        } catch (error) {
            console.error('Ошибка обновления статистики пользователя:', error);
            throw error;
        }
    }

    // Методы для работы с тестами
    async getAllTests() {
        try {
            const tests = await this.allQuery(`
                SELECT t.*, COUNT(q.id) as questions_count
                FROM tests t
                LEFT JOIN questions q ON q.id_test = t.id
                GROUP BY t.id
                ORDER BY t.id
            `);
            return tests;
        } catch (error) {
            console.error('Ошибка получения тестов:', error);
            throw error;
        }
    }

    async getTestById(id) {
        try {
            const test = await this.getQuery('SELECT * FROM tests WHERE id = ?', [id]);
            if (test) {
                const questions = await this.getAllQuestionsByTest(id);
                test.questions = questions;
            }
            return test;
        } catch (error) {
            console.error('Ошибка получения теста ', id, ': ', error);
            throw error;
        }
    }

    async getAllQuestionsByTest(testId) {
        try {
            const rows = await this.allQuery(
                'SELECT * FROM questions WHERE id_test = ? ORDER BY sort_order, id',
                [testId]
            );
            return rows.map(row => ({
                ...row,
                options: row.options ? JSON.parse(row.options) : [],
                correct: row.correct ? JSON.parse(row.correct) : []
            }));
        } catch (error) {
            console.error('Ошибка получения вопросов теста:', error);
            throw error;
        }
    }

    async getQuestionById(id) {
        try {
            const row = await this.getQuery(`
                SELECT q.*, t.name as test_name 
                FROM questions q
                LEFT JOIN tests t ON t.id = q.id_test
                WHERE q.id = ?
            `, [id]);
            if (row) {
                return {
                    ...row,
                    options: row.options ? JSON.parse(row.options) : [],
                    correct: row.correct ? JSON.parse(row.correct) : []
                };
            }
            return null;
        } catch (error) {
            console.error('Ошибка получения вопроса:', error);
            throw error;
        }
    }

    // Методы для работы с результатами !!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!
    async saveFullTestResult(userId, testId, totalScore) {
        try {
            // Проверяем наличие записи
            const existingResult = await this.allQuery(
                `SELECT id, score FROM results WHERE id_user = ? AND id_test = ?`,
                [userId, testId]
            );
            if (existingResult.length > 0) {
                // Обновляем существующую запись
                await this.runQuery(
                    `UPDATE results SET score = ?, created_at = CURRENT_TIMESTAMP WHERE id_user = ? AND id_test = ?`,
                    [totalScore, userId, testId]
                );
            } else {
                // Создаём новую запись
                await this.runQuery(
                    `INSERT INTO results (id_user, id_test, score) VALUES (?, ?, ?)`,
                    [userId, testId, totalScore]
                );
            }
    
            // Обновляем статистику пользователя
            await this.updateUserStats(userId);
    
            return true;
        } catch (error) {
            console.error('Ошибка сохранения результатов теста:', error);
            throw error;
        }
    }

    async getUserResults(userId, limit = 10) {
        try {
            const results = await this.allQuery(
                `SELECT 
                    r.id, 
                    r.id_user, 
                    r.id_test, 
                    r.score, 
                    r.created_at,
                    t.name AS test_name, 
                    u.name AS user_name
                 FROM results r
                 LEFT JOIN tests t ON t.id = r.id_test
                 LEFT JOIN users u ON u.id = r.id_user
                 WHERE r.id_user = ?
                 ORDER BY r.created_at DESC
                 LIMIT ?`,
                [userId, limit]
            );
            return results;
        } catch (error) {
            console.error('Ошибка получения результатов пользователя:', error);
            throw error;
        }
    }

    async createTest({ name, creator = null, description = null, max_score = 0, time_limit = null, is_active = 1 }) {
        try {
            const result = await this.runQuery(
                `INSERT INTO tests (name, creator, description, max_score, time_limit, is_active) VALUES (?, ?, ?, ?, ?, ?)`,
                [name, creator, description, max_score, time_limit, is_active]
            );
            return result.lastID;
        } catch (err) {
            console.error('createTest error:', err);
            throw err;
        }
    }

    async updateTest(id, fields) {
        try {
            const sets = [];
            const params = [];
            for (const key of Object.keys(fields)) {
                sets.push(`${key} = ?`);
                params.push(fields[key]);
            }
            if (sets.length === 0) return false;
            params.push(id);
            await this.runQuery(`UPDATE tests SET ${sets.join(', ')} WHERE id = ?`, params);
            return true;
        } catch (err) {
            console.error('updateTest error:', err);
            throw err;
        }
    }

    async deleteTest(id) {
        try {
            await this.runQuery(`DELETE FROM questions WHERE id_test = ?`, [id]);
            await this.runQuery(`DELETE FROM results WHERE id_test = ?`, [id]);
            await this.runQuery(`DELETE FROM tests WHERE id = ?`, [id]);
            return true;
        } catch (err) {
            console.error('deleteTest error:', err);
            throw err;
        }
    }

    async createQuestion({ id_test, type, text, points = 0, options = [], correct = [], sort_order = 0 }) {
        try {
            const opts = options && options.length ? JSON.stringify(options) : JSON.stringify([]);
            const corr = correct && (typeof correct === 'object') ? JSON.stringify(correct) : JSON.stringify([]);
            const result = await this.runQuery(
                `INSERT INTO questions (id_test, type, text, points, options, correct, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?)`,
                [id_test, type, text, points, opts, corr, sort_order]
            );
            return result.lastID;
        } catch (err) {
            console.error('createQuestion error:', err);
            throw err;
        }
    }
      
    async updateQuestion(id, fields) {
        try {
            const sets = [];
            const params = [];
            for (const key of Object.keys(fields)) {
                let val = fields[key];
                if ((key === 'options' || key === 'correct') && typeof val !== 'string') {
                    val = JSON.stringify(val);
                }
                sets.push(`${key} = ?`);
                params.push(val);
            }
            if (sets.length === 0) return false;
            params.push(id);
            await this.runQuery(`UPDATE questions SET ${sets.join(', ')} WHERE id = ?`, params);
            return true;
        } catch (err) {
            console.error('updateQuestion error:', err);
            throw err;
        }
    }
      
    async deleteQuestion(id) {
        try {
            await this.runQuery(`DELETE FROM questions WHERE id = ?`, [id]);
            return true;
        } catch (err) {
            console.error('deleteQuestion error:', err);
            throw err;
        }
    }

    close() {
        if (this.db) {
            this.db.close();
        }
    }
}

module.exports = Database;