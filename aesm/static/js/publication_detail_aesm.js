// Menu mobile (hamburger)
const hamburger = document.getElementById('hamburger')
const mobileMenu = document.getElementById('mobileMenu')
if (hamburger && mobileMenu) {
    hamburger.addEventListener('click', () => {
        hamburger.classList.toggle('open')
        mobileMenu.classList.toggle('open')
    })
    mobileMenu.querySelectorAll('a').forEach(link =>
        link.addEventListener('click', () => {
            hamburger.classList.remove('open')
            mobileMenu.classList.remove('open')
        })
    )
}

function getCookie(name){

    return document.cookie
        .split('; ')
        .find(row => row.startsWith(name + '='))
        ?.split('=')[1]

}

const csrftoken = getCookie('csrftoken')


document.querySelectorAll('.like-btn').forEach(button => {

    button.addEventListener('click', function () {

        const pubId = this.dataset.id
        const url = this.dataset.url
        const isAuthenticated = document.body.dataset.authenticated === 'true'

        // Visiteur non connecté : on l'envoie se connecter plutôt que
        // de tenter un appel qui échouerait silencieusement (erreur
        // JSON.parse dans la console, aucun retour visible pour lui).
        if (!isAuthenticated) {
            window.location.href = `/accounts/login/?next=${encodeURIComponent(window.location.pathname)}`
            return
        }

        const icon = this.querySelector('i')
        const text = this.querySelector('.like-text')

        fetch(url, {

            method: 'POST',

            headers: {
                'X-CSRFToken': csrftoken
            }

        })

        .then(response => {
            if (!response.ok) {
                throw new Error('Requête échouée')
            }
            return response.json()
        })

        .then(data => {

            document.getElementById(`count-${pubId}`).textContent =
                data.likes_count

            if(data.liked){

                icon.classList.remove('fa-regular')

                icon.classList.add('fa-solid')
                icon.classList.add('liked')

                text.textContent = "J'aime deja"

            } else {

                icon.classList.remove('fa-solid')
                icon.classList.remove('liked')

                icon.classList.add('fa-regular')

                text.textContent = "J'aime"

            }

        })

        .catch(() => {
            // Feedback discret plutôt qu'un échec silencieux.
            text.textContent = "Erreur, réessayez"
        })

    })

})