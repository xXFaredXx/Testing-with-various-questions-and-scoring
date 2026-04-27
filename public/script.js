class TestingSystem {
    constructor() {
        this.currentUser = null;
        this.currentTest = null;
        this.currentAnswers = {};
        this.questions = [];
        this.init();
    }

    async init() {
        await this.checkSessionUser();
        await this.loadTests();
        this.attachEventListeners();
        this.updateUserStats();
    }

    async checkSessionUser() {
        try {
            const resp = await fetch('/me', { credentials: 'include' });
            const data = await resp.json();
            if (data.authenticated) {
                this.currentUser = data.user;
                document.getElementById('userName').value = this.currentUser.name;
                localStorage.setItem('testUserName', this.currentUser.name);
                document.getElementById('passwdPanel').style.display = 'none';
                document.getElementById('loginUserBtn').style.display = 'none';
                document.getElementById('registerUserBtn').style.display = 'none';
                document.getElementById('logoutBtn').style.display = '';
                document.getElementById('profileBtn').style.display = '';
                if (data.user.role != "admin")
                    document.getElementById('editTestOpenBtn').style.display = 'none';
                else document.getElementById('editTestOpenBtn').style.display = '';
                this.updateUserStats();
            } else {
                document.getElementById('passwdPanel').style.display = '';
                document.getElementById('loginUserBtn').style.display = '';
                document.getElementById('registerUserBtn').style.display = '';
                document.getElementById('logoutBtn').style.display = 'none';
                document.getElementById('profileBtn').style.display = 'none';
                document.getElementById('editTestOpenBtn').style.display = 'none';
            }
        } catch (err) {
            console.error('Session check error:', err);
        }
    }
        
     async registerOrLogin(username, password, isRegister = false) {
        try {
            const url = isRegister ? '/register' : '/login';
            const resp = await fetch(url, {
                method: 'POST',
                credentials: 'include',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ username, password })
            });
            const data = await resp.json();
            if (data.success) {
            // Получаем актуального пользователя из /me
                await this.checkSessionUser();
                return true;
            } else {
                alert(data.error || 'Ошибка при авторизации');
                return false;
            }
        } catch (err) {
            console.error('Auth error:', err);
            alert('Сетевая ошибка при авторизации');
            return false;
        }
    }
        
    async logout() {
        try {
            const resp = await fetch('/logout', { method: 'POST', credentials: 'include' });
            const data = await resp.json();
        if (data.success) {
            this.currentUser = null;
            localStorage.removeItem('testUserName');
            document.getElementById('completedTests').innerText = 0;
            document.getElementById('totalUserScore').innerText = 0;
            this.checkSessionUser();
            alert('Вы вышли из системы')
        } else {
            alert('Ошибка при выходе');
        }
        } catch (err) {
            console.error('Logout error:', err);
        }
    }

    async openProfile() {
        try {
            const resp = await fetch('/api/results/user/' + this.currentUser.id, { credentials: 'include' });
            const data = await resp.json();

            if (!data.success) {
                alert('Не удалось загрузить профиль');
                return;
            }

            document.getElementById('name-header').innerHTML = `Профиль ${this.escapeHtml(this.currentUser.name)}`

            const rows = data.data || [];
            document.getElementById('profileContent').innerHTML = `
                <div class="profile-card">
                    <h3>Пройденные тесты</h3>
                    ${rows.length ? rows.map(r => `
                        <p>${this.escapeHtml(r.test_name || 'Тест')} — ${r.score} баллов</p>
                    `).join('') : '<p>Результатов пока нет</p>'}
                </div>
            `;

            document.getElementById('profileModal').style.display = 'flex';
        } catch (error) {
                console.error('Ошибка входа:', error);
        }
    }

    async loadTests() {
        try {
            const response = await fetch('/api/tests');
            const data = await response.json();
            if (data.success) {
                this.renderTests(data.data);
                document.getElementById('totalTests').innerText = data.data.length;
            }
        } catch (error) {
            console.error('Ошибка загрузки тестов:', error);
            document.getElementById('testsList').innerHTML = 
                '<div class="loader">Ошибка загрузки тестов</div>';
        }
    }

    renderTests(tests) {
        const container = document.getElementById('testsList');
        if (!tests.length) {
            container.innerHTML = '<div class="loader">Нет доступных тестов</div>';
            return;
        }

        container.innerHTML = tests.map(test => `
            <div class="test-card" data-test-id="${test.id}">
                <h3>${this.escapeHtml(test.name)}</h3>
                <p>${this.escapeHtml(test.description || 'Описание отсутствует')}</p>
                <div class="test-stats">
                    <span>📊 Вопросов: ${test.questions_count || 0}</span>
                    <span>⭐ Макс. баллов: ${test.max_score}</span>
                    ${test.time_limit ? `<span>⏱️ ${test.time_limit} мин</span>` : ''}
                </div>
                <button class="btn-start" data-test-id="${test.id}">Начать тест</button>
            </div>
        `).join('');

        // Добавляем обработчики на кнопки
        document.querySelectorAll('.btn-start').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const testId = btn.getAttribute('data-test-id');
                this.startTest(testId);
            });
        });
    }

    async startTest(testId) {
        if (!this.currentUser) {
            alert('Пожалуйста, авторизуйтесь');
            return;
        }

        try {
            const response = await fetch(`/api/tests/${testId}`);
            const data = await response.json();
            if (data.success) {
                this.currentTest = data.data;
                this.questions = data.data.questions || [];
                this.initializeAnswers();
                this.renderTest();
                this.showTestWindow();
            }
        } catch (error) {
            console.error('Ошибка загрузки теста:', error);
            alert('Ошибка загрузки теста');
        }
    }

    initializeAnswers() {
        this.currentAnswers = {};
        this.questions.forEach(question => {
            switch (question.type) {
                case 'single':
                    this.currentAnswers[question.id] = null;
                    break;
                case 'multiple':
                    this.currentAnswers[question.id] = [];
                    break;
                case 'text':
                case 'number':
                    this.currentAnswers[question.id] = '';
                    break;
                case 'match':
                    this.currentAnswers[question.id] = {};
                    break;
            }
        });
    }

    renderTest() {
        document.getElementById('testTitle').innerText = this.currentTest.name;
        document.getElementById('totalQuestionsCount').innerText = this.questions.length;
        document.getElementById('testMaxScore').innerText = this.currentTest.max_score;

        const container = document.getElementById('questionsContainer');
        
        if (!this.questions.length) {
            container.innerHTML = '<div class="loader">Нет вопросов в тесте</div>';
            return;
        }

        let html = '';
        this.questions.forEach((question, index) => {
            html += `
                <div class="question-card" data-id="${question.id}">
                    <div class="question-header">
                        <div class="question-text">${index + 1}. ${this.escapeHtml(question.text)}</div>
                        <div class="question-points">${question.points} баллов</div>
                    </div>
                    <div class="options-area" data-qid="${question.id}">
                        ${this.renderQuestionByType(question)}
                    </div>
                </div>
            `;
        });
        container.innerHTML = html;
        this.restoreAnswers();
        this.attachQuestionListeners();
    }

    renderQuestionByType(question) {
        switch (question.type) {
            case 'single':
                return this.renderSingleChoice(question);
            case 'multiple':
                return this.renderMultipleChoice(question);
            case 'text':
                return this.renderTextInput(question);
            case 'number':
                return this.renderNumberInput(question);
            case 'match':
                return this.renderMatchPairs(question);
            default:
                return '<div>Неизвестный тип вопроса</div>';
        }
    }

    renderSingleChoice(question) {
        let html = '';
        question.options.forEach((option, idx) => {
            html += `
                <div class="option-item">
                    <label>
                        <input type="radio" name="q_${question.id}" value="${idx}" data-qid="${question.id}" data-type="single">
                        <span class="option-text">${this.escapeHtml(option)}</span>
                    </label>
                </div>
            `;
        });
        return html;
    }

    renderMultipleChoice(question) {
        let html = '';
        question.options.forEach((option, idx) => {
            html += `
                <div class="option-item">
                    <label>
                        <input type="checkbox" value="${idx}" data-qid="${question.id}" data-type="multiple">
                        <span class="option-text">${this.escapeHtml(option)}</span>
                    </label>
                </div>
            `;
        });
        return html;
    }

    renderTextInput(question) {
        return `
            <div class="text-answer">
                <input type="text" placeholder="Введите ваш ответ..." data-qid="${question.id}" data-type="text">
            </div>
        `;
    }

    renderNumberInput(question) {
        return `
            <div class="number-answer">
                <input type="number" placeholder="Введите число..." data-qid="${question.id}" data-type="number">
            </div>
        `;
    }

    renderMatchPairs(question) {
        let html = '<div class="match-pairs">';
        const pairs = question.options;
        pairs.forEach((pair, idx) => {
            html += `
                <div class="match-row">
                    <div class="match-left">${this.escapeHtml(pair.left)}</div>
                    <div class="match-right">
                        <select data-qid="${question.id}" data-pairidx="${idx}" data-type="match">
                            <option value="">-- Выберите соответствие --</option>
            `;
            pair.matches.forEach(match => {
                html += `<option value="${this.escapeHtml(match)}">${this.escapeHtml(match)}</option>`;
            });
            html += `
                        </select>
                    </div>
                </div>
            `;
        });
        html += '</div>';
        return html;
    }

    restoreAnswers() {
        for (const [qid, answer] of Object.entries(this.currentAnswers)) {
            const question = this.questions.find(q => q.id == qid);
            if (!question) continue;

            if (question.type === 'single' && answer !== null) {
                const radio = document.querySelector(`input[name="q_${qid}"][value="${answer}"]`);
                if (radio) radio.checked = true;
            } 
            else if (question.type === 'multiple' && Array.isArray(answer)) {
                answer.forEach(val => {
                    const checkbox = document.querySelector(`input[data-qid="${qid}"][value="${val}"]`);
                    if (checkbox) checkbox.checked = true;
                });
            }
            else if ((question.type === 'text' || question.type === 'number') && answer) {
                const input = document.querySelector(`input[data-qid="${qid}"]`);
                if (input) input.value = answer;
            }
            else if (question.type === 'match' && typeof answer === 'object') {
                for (const [pairIdx, selected] of Object.entries(answer)) {
                    const select = document.querySelector(`select[data-qid="${qid}"][data-pairidx="${pairIdx}"]`);
                    if (select && selected) select.value = selected;
                }
            }
        }
    }

    attachQuestionListeners() {
        // Делегирование событий
        document.getElementById('questionsContainer').addEventListener('change', (e) => {
            const target = e.target;
            const qid = target.getAttribute('data-qid');
            if (!qid) return;

            if (target.type === 'radio') {
                this.currentAnswers[qid] = parseInt(target.value);
            } 
            else if (target.type === 'checkbox') {
                const current = this.currentAnswers[qid] || [];
                const val = parseInt(target.value);
                if (target.checked) {
                    if (!current.includes(val)) current.push(val);
                } else {
                    this.currentAnswers[qid] = current.filter(v => v !== val);
                }
            }
            else if (target.tagName === 'SELECT') {
                const pairIdx = target.getAttribute('data-pairidx');
                if (!this.currentAnswers[qid]) this.currentAnswers[qid] = {};
                this.currentAnswers[qid][pairIdx] = target.value;
            }
        });

        document.getElementById('questionsContainer').addEventListener('input', (e) => {
            const target = e.target;
            const qid = target.getAttribute('data-qid');
            if (qid && (target.type === 'text' || target.type === 'number')) {
                this.currentAnswers[qid] = target.value;
            }
        });
    }

    async calculateAndSaveResults() {
        let totalScore = 0;
        const maxScore = this.currentTest.max_score;
        const detailedAnswers = [];

        for (const question of this.questions) {
            const userAnswer = this.currentAnswers[question.id];
            let isCorrect = false;
            let earnedPoints = 0;

            switch (question.type) {
                case 'single':
                    if (userAnswer !== null && question.correct.includes(userAnswer)) {
                        isCorrect = true;
                        earnedPoints = question.points;
                    }
                    break;
                case 'multiple':
                    if (Array.isArray(userAnswer) && userAnswer.length === question.correct.length) {
                        const sortedUser = [...userAnswer].sort();
                        const sortedCorrect = [...question.correct].sort();
                        isCorrect = sortedUser.every((val, idx) => val === sortedCorrect[idx]);
                        if (isCorrect) earnedPoints = question.points;
                    }
                    break;
                case 'text':
                    if (userAnswer && userAnswer.toString().trim()) {
                        const userText = userAnswer.toString().trim().toLowerCase();
                        isCorrect = question.correct.some(correct => 
                            correct.toLowerCase() === userText || userText.includes(correct.toLowerCase())
                        );
                        if (isCorrect) earnedPoints = question.points;
                    }
                    break;
                case 'number':
                    if (userAnswer && !isNaN(parseFloat(userAnswer))) {
                        const userNum = parseFloat(userAnswer);
                        isCorrect = question.correct.includes(userNum);
                        if (isCorrect) earnedPoints = question.points;
                    }
                    break;
                case 'match':
                    if (userAnswer && typeof userAnswer === 'object') {
                        let allMatch = true;
                        for (let i = 0; i < question.options.length; i++) {
                            const selected = userAnswer[i];
                            const correctMatch = question.correct.pairs[i].correct;
                            if (selected !== correctMatch) {
                                allMatch = false;
                                break;
                            }
                        }
                        isCorrect = allMatch;
                        if (isCorrect) earnedPoints = question.points;
                    }
                    break;
            }
            totalScore += earnedPoints;
            detailedAnswers.push({
                id: question.id,
                text: question.text,
                userAnswer: userAnswer,
                isCorrect: isCorrect,
                points: earnedPoints,
                maxPoints: question.points
            });
        }

        // Сохраняем результаты в базу данных
        try {
            const response = await fetch('/api/results', {
                method: 'POST',
                credentials: 'include',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    user_name: this.currentUser.name,
                    test_id: this.currentTest.id,
                    total_score: totalScore
                })
            });
            const data = await response.json();
            if (data.success) {
                console.log('Результаты успешно сохранены');
                this.showResults(totalScore, maxScore, detailedAnswers);
                await this.checkSessionUser();
            } else {
                console.error('Ошибка сохранения:', data.error);
                alert('Ошибка сохранения результатов');
            }
        } catch (error) {
            console.error('Ошибка при сохранении:', error);
            alert('Ошибка сохранения результатов');
        }
    }

    showResults(score, maxScore, answers) {
        const percentage = (score / maxScore) * 100;
        
        let answersHtml = '<h4>Детальный разбор:</h4>';
        answers.forEach(answer => {
            const statusIcon = answer.isCorrect ? '✅' : '❌';
            answersHtml += `
                <div class="answer-detail ${answer.isCorrect ? 'correct' : 'incorrect'}">
                    <strong>${this.escapeHtml(answer.text)}</strong><br>
                    ${statusIcon} ${answer.isCorrect ? 'Правильно' : 'Неправильно'} | Баллы: ${answer.points}/${answer.maxPoints}
                </div>
            `;
        });

        const resultHtml = `
            <div class="result-score">
                <div class="score-circle">
                    <div class="score-number">${score}</div>
                    <div class="score-max">/${maxScore}</div>
                </div>
                <div class="percentage">${percentage.toFixed(1)}%</div>
                <div class="result-details">
                    <p>${this.getResultMessage(percentage)}</p>
                </div>
            </div>
            ${answersHtml}
        `;

        document.getElementById('resultContent').innerHTML = resultHtml;
        document.getElementById('resultModal').style.display = 'flex';
    }

    getResultMessage(percentage) {
        if (percentage >= 90) return '🏆 Превосходно! Вы эксперт в этой области!';
        if (percentage >= 70) return '🎉 Отлично! Хороший результат!';
        if (percentage >= 50) return '👍 Неплохо, но есть куда расти!';
        if (percentage >= 30) return '📚 Стоит повторить материал';
        return '💪 Не сдавайтесь! Попробуйте ещё раз';
    }

    async updateUserStats() {
        if (this.currentUser) {
            document.getElementById('completedTests').innerText = this.currentUser.count_test || 0;
            document.getElementById('totalUserScore').innerText = this.currentUser.total_score || 0;
        }
    }

    showTestWindow() {
        document.getElementById('mainWindow').classList.remove('active');
        document.getElementById('testWindow').classList.add('active');
    }

    showMainWindow() {
        document.getElementById('testWindow').classList.remove('active');
        document.getElementById('mainWindow').classList.add('active');
        this.loadTests(); // Обновляем список тестов
    }

    resetTest() {
        if (confirm('Вы уверены, что хотите сбросить все ответы?')) {
            this.initializeAnswers();
            this.renderTest();
        }
    }

    attachEventListeners() {
        // Кнопки авторизации и выхода
        document.getElementById('loginUserBtn').addEventListener('click', async () => {
            const username = document.getElementById('userName').value.trim();
            const password = document.getElementById('userPasswd').value.trim();
            if (username && password) {
                try {const success = await this.registerOrLogin(username, password, false);
                    if (success) {
                        localStorage.setItem('testUserName', username);
                        alert('Вы авторизовались!');
                    }
                } catch (err) {
                    console.error('Register error:', err);
                    res.status(500).json({ success: false, error: 'Серверная ошибка' });
                }
            } else {
                alert('Введите имя и пароль');
                return;
            }
        });

        document.getElementById('registerUserBtn').addEventListener('click', async () => {
            const username = document.getElementById('userName').value.trim();
            const password = document.getElementById('userPasswd').value.trim();
            if (username && password) {
                try {const success = await this.registerOrLogin(username, password, true);
                    if (success) {
                        localStorage.setItem('testUserName', username);
                        alert('Вы зарегистрировались и вошли в систему!');
                    }
                } catch (err) {
                    console.error('Register error:', err);
                    res.status(500).json({ success: false, error: 'Серверная ошибка' });
                }
            } else {
                alert('Введите имя и пароль');
                return;
            }
        });

        document.getElementById('logoutBtn').addEventListener('click', async () => {
            await this.logout();
            this.updateUserStats();
        });

        document.getElementById('editTestOpenBtn').addEventListener('click', async () => {
            if (this.currentUser.role == "admin"){
                window.location.href = '/admin'
            } else {
                alert("Требуются права администратора");
                return;
            }
        });

        // Кнопка назад
        document.getElementById('backToTestsBtn').addEventListener('click', () => {
            this.showMainWindow();
        });

        // Кнопка завершения теста
        document.getElementById('submitTestBtn').addEventListener('click', () => {
            if (confirm('Завершить тест и посмотреть результат?')) {
                this.calculateAndSaveResults();
            }
        });

        // Кнопка сброса теста
        document.getElementById('resetTestBtn').addEventListener('click', () => {
            this.resetTest();
        });

        // Закрытие модального окна
        document.getElementById('closeResultModal').addEventListener('click', () => {
            document.getElementById('resultModal').style.display = 'none';
            this.showMainWindow();
        });

        // Закрытие по клику вне display
        document.getElementById('resultModal').addEventListener('click', (e) => {
            if (e.target === document.getElementById('resultModal')) {
                document.getElementById('resultModal').style.display = '';
                this.showMainWindow();
            }
        });

        document.getElementById('profileBtn').addEventListener('click', () => {
            this.openProfile();
        });

        document.getElementById('closeProfileModal').addEventListener('click', () => {
            document.getElementById('profileModal').style.display = 'none';
        });

        document.getElementById('profileModal').addEventListener('click', (e) => {
            if (e.target === document.getElementById('profileModal')) {
                document.getElementById('profileModal').style.display = 'none';
            }
        });

    }

    escapeHtml(str) {
        if (!str) return '';
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }
}

// Запуск
document.addEventListener('DOMContentLoaded', () => {
    new TestingSystem();
});