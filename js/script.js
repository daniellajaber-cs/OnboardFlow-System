// Onboarding Progress
const checkboxes = document.querySelectorAll('.task-checkbox');
const progressPercent = document.getElementById('progressPercent');
const progressText = document.getElementById('progressText');
const progressFill = document.getElementById('progressFill');
const onboardingStatus = document.getElementById('onboardingStatus');
const completionMessage = document.getElementById('completionMessage');

function updateProgress() {
    const totalTasks = checkboxes.length;
    let completedTasks = 0;

    checkboxes.forEach(function (checkbox) {
        if (checkbox.checked) {
            completedTasks += 1;
            checkbox.closest('.task-item').classList.add('completed');
        } else {
            checkbox.closest('.task-item').classList.remove('completed');
        }
    });

    const progress = Math.round((completedTasks / totalTasks) * 100);
    progressPercent.textContent = progress + '%';
    progressText.textContent = completedTasks + ' of ' + totalTasks + ' onboarding tasks completed';
    progressFill.style.width = progress + '%';

    if (progress === 100) {
        onboardingStatus.textContent = 'COMPLETED';
        onboardingStatus.classList.remove('in-progress');
        onboardingStatus.classList.add('completed');
        completionMessage.classList.remove('hidden');
    } else {
        onboardingStatus.textContent = 'IN PROGRESS';
        onboardingStatus.classList.remove('completed');
        onboardingStatus.classList.add('in-progress');
        completionMessage.classList.add('hidden');
    }
}

checkboxes.forEach(function (checkbox) {
    checkbox.addEventListener('change', updateProgress);
});

updateProgress();

// Character Counter
const messageField = document.getElementById('message');
const characterCount = document.getElementById('characterCount');

messageField.addEventListener('input', function () {
    const length = messageField.value.length;
    characterCount.textContent = length + ' / 300';

    if (length >= 250) {
        characterCount.classList.add('character-warning');
    } else {
        characterCount.classList.remove('character-warning');
    }
});

// Form Validation
const demoForm = document.getElementById('demoForm');
const fullName = document.getElementById('fullName');
const email = document.getElementById('email');
const company = document.getElementById('company');
const fullNameError = document.getElementById('fullNameError');
const emailError = document.getElementById('emailError');
const companyError = document.getElementById('companyError');
const messageError = document.getElementById('messageError');
const formSuccess = document.getElementById('formSuccess');

function clearErrors() {
    fullNameError.textContent = '';
    emailError.textContent = '';
    companyError.textContent = '';
    messageError.textContent = '';
    fullName.classList.remove('input-error');
    email.classList.remove('input-error');
    company.classList.remove('input-error');
    messageField.classList.remove('input-error');
    formSuccess.classList.add('hidden');
    formSuccess.textContent = '';
}

function validateForm() {
    let isValid = true;
    clearErrors();

    if (fullName.value.trim() === '') {
        fullNameError.textContent = 'Please enter your full name.';
        fullName.classList.add('input-error');
        isValid = false;
    }

    const emailValue = email.value.trim();
    if (emailValue === '') {
        emailError.textContent = 'Please enter your work email.';
        email.classList.add('input-error');
        isValid = false;
    } else if (!emailValue.includes('@') || !emailValue.includes('.')) {
        emailError.textContent = 'Please enter a valid email address.';
        email.classList.add('input-error');
        isValid = false;
    }

    if (company.value.trim() === '') {
        companyError.textContent = 'Please enter your company name.';
        company.classList.add('input-error');
        isValid = false;
    }

    const messageValue = messageField.value.trim();
    if (messageValue === '') {
        messageError.textContent = 'Please enter a message.';
        messageField.classList.add('input-error');
        isValid = false;
    } else if (messageValue.length < 10) {
        messageError.textContent = 'Message must contain at least 10 characters.';
        messageField.classList.add('input-error');
        isValid = false;
    }

    return isValid;
}

fullName.addEventListener('input', function () {
    fullNameError.textContent = '';
    fullName.classList.remove('input-error');
});

email.addEventListener('input', function () {
    emailError.textContent = '';
    email.classList.remove('input-error');
});

company.addEventListener('input', function () {
    companyError.textContent = '';
    company.classList.remove('input-error');
});

messageField.addEventListener('input', function () {
    messageError.textContent = '';
    messageField.classList.remove('input-error');
});

demoForm.addEventListener('submit', function (event) {
    event.preventDefault();

    if (validateForm()) {
        formSuccess.textContent = 'Thank you, ' + fullName.value.trim() + '! Your demo request has been submitted successfully.';
        formSuccess.classList.remove('hidden');
        demoForm.reset();
        characterCount.textContent = '0 / 300';
    }
});

// Dashboard Task Click Event
const dashboardTasks = document.querySelectorAll('.dashboard-task');

dashboardTasks.forEach(function (task) {
    task.addEventListener('click', function () {
        task.classList.toggle('selected-task');
    });
});
