// Функция, подхватывает изменяемый айди элемента в HTML и использует его во вложенных функциях
(async function(){
    // Простой админ-клиент
    const el = id => document.getElementById(id);
    let currentTest = null;
    let currentQuestions = [];
    async function api(path, method='GET', body=null) {
        const opts = { method, headers: {} , credentials: 'include' };
        if (body) {
            opts.headers['Content-Type'] = 'application/json';
            opts.body = JSON.stringify(body);
        }
        const res = await fetch(path, opts);
        return res.json();
    }
  
    async function loadTests(){
        const data = await api('/admin/tests');
        if (!data.success) {
            el('testsList').innerHTML = 'Ошибка загрузки';
            return;
        }
        const tests = data.data;
        el('testsList').innerHTML = tests.map(t => `
            <div class="list-item" data-id="${t.id}">
            <div>
                <strong>${escapeHtml(t.name)}</strong><br>
                <small>${escapeHtml(t.description||'')}</small>
            </div>
            <div>
                <button class="btn btnEdit" data-id="${t.id}">Редактировать</button>
                <button class="btn btnDelete" data-id="${t.id}">Удалить</button>
            </div>
            </div>
        `).join('');
        // events
        document.querySelectorAll('.btnEdit').forEach(b => b.onclick = () => editTest(b.dataset.id));
        document.querySelectorAll('.btnDelete').forEach(b => b.onclick = () => deleteTest(b.dataset.id));
    }
  
    function escapeHtml(s){ if(!s) return ''; return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
  
    async function editTest(id){
        const datat = await api('/admin/tests/' + id);
        if (!datat.success) { alert('Не найден тест'); return; }
        currentTest = datat.data;
        renderEditor();
    }
  
    function renderEditor(){
        if (!currentTest) {
            el('editorTitle').innerText = 'Выберите тест';
            el('editorContent').innerHTML = '';
            return;
        }
        el('editorTitle').innerText = 'Редактор: ' + currentTest.name;
        el('editorContent').innerHTML = `
            <div class="field">
                <label>Название</label>
                <input type="text" id="e_name" value="${escapeHtml(currentTest.name)}" />
            </div>
            <div class="field">
                <label>Описание</label>
                <textarea id="e_description">${escapeHtml(currentTest.description||'')}</textarea>
            </div>
            <div class="field">
                <label>Макс. баллы</label>
                <div id="e_max_score" style="padding:8px 0; font-weight:600;">0</div>
            </div>
            <div class="field">
                <label>Время на прохождение теста</label>
                <input type="text" id="e_time_limit" value="${escapeHtml(currentTest.time_limit)}" />
            </div>

            <div class="field">
                <button id="btnSaveTest" class="btn">Сохранить тест</button>
                <button id="btnReloadQuestions" class="btn">Загрузить вопросы</button>
                <button id="btnNewQuestion" class="btn">Новый вопрос</button>
            </div>
            <hr/>
            <div id="questionEditorArea"></div>
            <div id="questionsArea"></div>
        `;
        el('btnSaveTest').onclick = saveTest;
        el('btnReloadQuestions').onclick = loadQuestions;
        el('btnNewQuestion').onclick = () => editQuestion({ id_test: currentTest.id, type: 'single', text: '', points: 1, options: [], correct: [], sort_order: 0 });
        loadQuestions();
    }

    function updateCalculatedMaxScore() {
        const total = (currentQuestions || []).reduce((sum, q) => sum + (Number(q.points) || 0), 0);
        const elScore = el('e_max_score');
        if (elScore) elScore.innerText = total;
    }
  
    async function saveTest(){
        const payload = {
            name: el('e_name').value.trim(),
            description: el('e_description').value.trim(),
            max_score: Number(el('e_max_score').innerText.trim()) || 0,
            time_limit: Number(el('e_time_limit').value) || null
        };
        const data = await api('/admin/tests/' + currentTest.id, 'PUT', payload);
        if (data.success) {
            alert('Сохранено');
            currentTest = data.data;
            loadTests();
            renderEditor();
        } else {
            alert('Ошибка: ' + (data.error||''));
        }
    }
  
    async function loadQuestions(){
        const res = await api('/admin/tests/' + currentTest.id + '/questions');
        if (!res.success) { 
            el('questionsArea').innerHTML = 'Ошибка'; 
            return; 
        }
        currentQuestions = res.data || [];
        el('questionsArea').innerHTML = currentQuestions.map(q => `
            <div class="list-item" data-qid="${q.id}">
            <div>
                <strong>[${q.type}] ${escapeHtml(q.text)}</strong><br>
                <small>Баллы: ${q.points}</small>
            </div>
            <div style="display:column;">
                <button class="btn btnQEdit" data-qid="${q.id}">✏️</button>
                <button class="btn btnQDel" data-qid="${q.id}">🗑️</button>
            </div>
            </div>
        `).join('');
        document.querySelectorAll('.btnQEdit').forEach(b => b.onclick = () => editQuestion(currentQuestions.find(x=>String(x.id)===b.dataset.qid)));
        document.querySelectorAll('.btnQDel').forEach(b => b.onclick = () => deleteQuestion(b.dataset.qid));
        updateCalculatedMaxScore();
    }
  
    // open question editor: q may be object or minimal template
    function editQuestion(q){
        // if q is id -> find from loaded list; but our caller passes object
        const qobj = typeof q === 'object'
            ? q
            : { id: null, id_test: currentTest.id, type: 'single', text:'', points:1, options: [], correct: [], sort_order:0 };
        // render form
        el('questionEditorArea').innerHTML = questionFormHtml(qobj);

        const container = el('questionEditorArea').firstElementChild;
        // attach handlers
        container.querySelector('.btnSaveQ').onclick = async () => {
            try {
                const payload = readQuestionForm(container);
                if (qobj.id) {
                    const res = await api('/admin/questions/' + qobj.id, 'PUT', payload);
                    if (res.success) { alert('Вопрос сохранён'); loadQuestions(); }
                    else alert('Ошибка: ' + (res.error||''));
                } else {
                    const res = await api('/admin/questions', 'POST', payload);
                    if (res.success) { alert('Вопрос создан'); loadQuestions(); }
                    else alert('Ошибка: ' + (res.error||''));
                }
            } catch (err) { 
                console.error(err); 
                alert('Ошибка'); 
            }
            container.remove();
        };
        container.querySelector('.btnCancelQ').onclick = () => container.remove();
    }
  
    function questionFormHtml(q){
        const optsJson = Array.isArray(q.options) ? q.options.join('\n') : '';
        const corrJson = Array.isArray(q.correct) ? q.correct.join(',') : '';
        return `
            <div style="border:1px dashed #ccc; padding:8px; margin-bottom:8px;">
            <div class="field"><label>Тип</label>
                <select class="q_type">
                <option value="single" ${q.type==='single'?'selected':''}>single</option>
                <option value="multiple" ${q.type==='multiple'?'selected':''}>multiple</option>
                <option value="text" ${q.type==='text'?'selected':''}>text</option>
                <option value="number" ${q.type==='number'?'selected':''}>number</option>
                <option value="match" ${q.type==='match'?'selected':''}>match</option>
                </select>
            </div>
            <div class="field"><label>Текст</label><input class="q_text" type="text" value="${escapeHtml(q.text||'')}" /></div>
            <div class="field"><label>Баллы</label><input class="q_points" type="number" value="${q.points||1}" /></div>
            <div class="field"><label>Порядок</label><input class="q_sort" type="number" value="${q.sort_order||0}" /></div>
            <div class="field"><label>Опции (каждая с новой строки) — для single/multiple/match</label><textarea class="q_options">${escapeHtml(optsJson)}</textarea></div>
            <div class="field"><label>Правильные ответы (для single/multiple: индексы через запятую; для text/number: значения через запятую; для match: JSON с pairs)</label><textarea class="q_correct">${escapeHtml(corrJson)}</textarea></div>
            <div>
                <button class="btn btnSaveQ">Сохранить</button>
                <button class="btn btnCancelQ">Отмена</button>
            </div>
            </div>
        `;
    }
  
    function readQuestionForm(container){
        const type = container.querySelector('.q_type').value;
        const text = container.querySelector('.q_text').value.trim();
        const points = Number(container.querySelector('.q_points').value) || 0;
        const sort_order = Number(container.querySelector('.q_sort').value) || 0;
        const rawOptions = container.querySelector('.q_options').value.split('\n').map(s=>s.trim()).filter(s=>s!=='');
        const rawCorrect = container.querySelector('.q_correct').value.trim();
        let correct;
        if (type === 'single' || type === 'multiple') {
            // ожидаем индексы через запятую
            correct = rawCorrect === '' ? [] : rawCorrect.split(',').map(s=>parseInt(s.trim())).filter(n => !isNaN(n));
        } else if (type === 'text') {
            correct = rawCorrect === '' ? [] : rawCorrect.split(',').map(s=>s.trim());
        } else if (type === 'number') {
            correct = rawCorrect === '' ? [] : rawCorrect.split(',').map(s=>parseFloat(s.trim())).filter(n => !isNaN(n));
        } else if (type === 'match') {
            // Ожидаем JSON в textarea для простоты (pairs array)
            try { correct = rawCorrect ? JSON.parse(rawCorrect) : { pairs: [] }; } catch (e) { correct = { pairs: [] }; }
        } else correct = [];
    
        return {
            id_test: currentTest.id,
            type, text, points,
            options: rawOptions,
            correct,
            sort_order
        };
    }
  
    async function deleteTest(id){
        if (!confirm('Удалить тест?')) return;
        const res = await api('/admin/tests/' + id, 'DELETE');
        if (res.success) { alert('Удалено'); loadTests(); el('editorContent').innerHTML = ''; currentTest = null; }
        else alert('Ошибка: ' + (res.error||''));
    }
  
    async function deleteQuestion(id){
        if (!confirm('Удалить вопрос?')) return;
        const res = await api('/admin/questions/' + id, 'DELETE');
        if (res.success) { alert('Удалено'); loadQuestions(); }
        else alert('Ошибка: ' + (res.error||''));
    }
  
    // Новый тест
    el('btnNewTest').onclick = async () => {
        const name = prompt('Название теста:');
        if (!name) return;
        const res = await api('/admin/tests', 'POST', { name, creator: 'admin', description: '', max_score: 0, time_limit: null, is_active: 1 });
        if (res.success) { await loadTests(); editTest(res.data.id); } else alert('Ошибка: ' + (res.error||''));
    };
  
    el('btnRefresh').onclick = () => loadTests();
    el('btnLogout').onclick = async () => { location.href = '/'; };
  
    // initial
    await loadTests();
  
  })();